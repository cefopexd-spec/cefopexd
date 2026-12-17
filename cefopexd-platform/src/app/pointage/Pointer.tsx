"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Download, Loader2, MapPin, RefreshCw, ScanLine, Share2, WifiOff } from "lucide-react";
import ScanneurQR from "@/components/qr/ScanneurQR";
import { fabriquerPreuve } from "@/components/pointage/preuve";
import { synchroniserMaintenant } from "@/components/pointage/synchro";
import {
  EVENEMENT_FILE, ajouterPointage, deviner, enAttente, garderCarte, jetonDuQR, jetonValide, lireCarte, noterPointageEnLigne,
  type CarteMembre, type PointageLocal, type ResultatLocal,
} from "@/lib/pointage-local";
import ResultatPointageCarte from "./ResultatPointage";
import { pointerMoi, type ResultatPointage } from "./actions";

/* Position du téléphone (le GPS fonctionne aussi sans Internet) */
function position(): Promise<{ lat: number | null; lng: number | null }> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok({ lat: null, lng: null });
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => ok({ lat: null, lng: null }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

/* =============================================
   POINTER : scan du QR code (affiche ou borne) avec le téléphone
   - avec Internet : enregistrement immédiat dans la base de gestion ;
   - sans Internet : le pointage est gardé sur le téléphone (heure, position)
     et envoyé tout seul au retour de la connexion ;
   - dans les deux cas : preuve en image JPEG à enregistrer ou partager.
   ============================================= */
export default function Pointer({ jeton, geo, carte: carteServeur, autoScan }: {
  jeton?: string;
  geo: boolean;
  carte?: CarteMembre | null;
  autoScan?: boolean;
}) {
  const router = useRouter();
  const [etat, setEtat] = useState<"attente" | "scan" | "envoi" | "fini">(jeton ? "envoi" : autoScan ? "scan" : "attente");
  const [resultat, setResultat] = useState<ResultatPointage | null>(null);
  const [erreur, setErreur] = useState("");
  const [horsLigne, setHorsLigne] = useState(false);
  const [preuve, setPreuve] = useState<{ url: string; nom: string } | null>(null);
  const [carte, setCarte] = useState<CarteMembre | null>(carteServeur ?? null);
  const [file, setFile] = useState<PointageLocal[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const lance = useRef(false);

  // Carte du membre gardée sur le téléphone (pour pointer sans Internet)
  useEffect(() => {
    if (carteServeur) garderCarte(carteServeur).then(() => setCarte(lireCarte() ?? carteServeur));
    else Promise.resolve().then(() => setCarte(lireCarte()));
  }, [carteServeur]);

  // Pointages en attente d'envoi
  const uid = carte?.uid;
  useEffect(() => {
    if (!uid) return;
    const lire = () => setFile(enAttente(uid));
    const enLigne = () => { if (navigator.onLine) synchroniserMaintenant(uid).then(lire); };
    Promise.resolve().then(lire);
    enLigne();
    window.addEventListener(EVENEMENT_FILE, lire);
    window.addEventListener("online", enLigne);
    return () => { window.removeEventListener(EVENEMENT_FILE, lire); window.removeEventListener("online", enLigne); };
  }, [uid]);

  const afficher = useCallback(async (r: ResultatLocal, reference: string, attente: boolean, c: CarteMembre | null) => {
    setResultat(r as ResultatPointage);
    setHorsLigne(attente);
    const membre = c ?? { uid: "", nom: r.nom, statut: "Membre du centre", detail: "", matricule: null, photo: null, categorie: r.categorie ?? "personnel" };
    const blob = await fabriquerPreuve(membre, r, reference, attente);
    if (blob) {
      const jour = r.jour ?? new Date().toISOString().slice(0, 10);
      setPreuve({ url: URL.createObjectURL(blob), nom: `Pointage-${r.action === "depart" ? "depart" : "arrivee"}-${jour}-${r.heure.replace(":", "h")}.jpg` });
    }
  }, []);

  const envoyer = useCallback(async (valeur: string) => {
    setEtat("envoi");
    setErreur("");
    setPreuve(null);
    // QR d'une caméra de salle ou d'une autre page du site : on l'ouvre directement
    try {
      const u = new URL(valeur);
      const site = /(^|\.)cefopexd\.com$/i.test(u.hostname) || u.origin === window.location.origin;
      if (site && !u.pathname.startsWith("/pointage")) { window.location.href = u.href; return; }
    } catch { /* pas un lien : code de pointage */ }
    const moment = new Date();
    const jet = jetonDuQR(valeur);
    if (!jetonValide(jet)) {
      setErreur("Ce QR code n'est pas celui du pointage du CeFoPExD (affiche ou borne).");
      setEtat("fini");
      return;
    }
    const sansReseau = !navigator.onLine;
    const { lat, lng } = geo || sansReseau ? await position() : { lat: null, lng: null };
    const c = lireCarte() ?? carte;

    if (!sansReseau) {
      try {
        const r = await pointerMoi(valeur, lat, lng, navigator.userAgent);
        if (r.ok) {
          navigator.vibrate?.(r.ok.action === "deja" ? 60 : [80, 60, 80]);
          if (c) noterPointageEnLigne(c.uid, moment, r.ok);
          await afficher(r.ok, r.reference ?? "—", false, c);
        } else setErreur(r.erreur ?? "Pointage impossible.");
        setEtat("fini");
        router.refresh();
        return;
      } catch {
        /* Internet coupé pendant l'envoi : on passe en mode hors ligne */
      }
    }

    // SANS INTERNET : le pointage est gardé sur le téléphone
    if (!c) {
      setErreur("Pour pointer sans Internet, ouvrez une première fois le pointage avec Internet : votre carte sera gardée sur ce téléphone.");
      setEtat("fini");
      return;
    }
    const { lat: la, lng: lo } = lat === null ? await position() : { lat, lng };
    const id = crypto.randomUUID();
    const devine = deviner(c.uid, moment, c.nom, c.categorie);
    ajouterPointage({ id, uid: c.uid, jeton: jet, moment: moment.toISOString(), lat: la, lng: lo, appareil: navigator.userAgent, devine });
    navigator.vibrate?.([80, 60, 80]);
    await afficher(devine, `HL-${id.slice(0, 8).toUpperCase()}`, true, c);
    setEtat("fini");
  }, [geo, router, carte, afficher]);

  useEffect(() => {
    if (jeton && !lance.current) {
      lance.current = true;
      envoyer(jeton);
    }
  }, [jeton, envoyer]);

  const partager = async () => {
    if (!preuve) return;
    try {
      const blob = await (await fetch(preuve.url)).blob();
      const f = new File([blob], preuve.nom, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: "Preuve de pointage CeFoPExD" });
    } catch {
      /* partage annulé */
    }
  };

  const envoyerMaintenant = async () => {
    if (!uid) return;
    setEnvoi(true);
    await synchroniserMaintenant(uid);
    setFile(enAttente(uid));
    setEnvoi(false);
    router.refresh();
  };

  return (
    <div className="pt-pointer">
      {etat === "envoi" && (
        <div className="pt-result is-info" role="status">
          <Loader2 size={40} className="spin" />
          <strong>Pointage en cours…</strong>
          {geo && <p><MapPin size={14} /> Vérification de votre position au centre.</p>}
        </div>
      )}
      {etat === "fini" && (horsLigne ? (
        <div className="pt-result is-offline" role="status">
          <WifiOff size={40} />
          <strong>{resultat?.action === "depart" ? "Départ" : resultat?.action === "deja" ? "Déjà pointé" : "Arrivée"} à {resultat?.heure} — enregistré sur le téléphone</strong>
          <p>Pas d&#39;Internet : votre pointage est gardé avec l&#39;heure et la position du scan. Il sera envoyé au centre automatiquement dès le retour de la connexion.</p>
        </div>
      ) : <ResultatPointageCarte r={resultat} erreur={erreur} />)}

      {preuve && etat === "fini" && (
        <div className="pt-preuve">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preuve.url} alt="Preuve de pointage" />
          <div className="pt-preuve-actions">
            <a href={preuve.url} download={preuve.nom} className="btn-hero-primary btn-sm"><Download size={16} /> Enregistrer l&#39;image (JPEG)</a>
            <button type="button" className="btn-hero-ghost btn-sm" onClick={partager}><Share2 size={16} /> Partager</button>
          </div>
          <p className="pt-hint">Sur le téléphone, un appui long sur l&#39;image permet aussi de l&#39;enregistrer dans la galerie.</p>
        </div>
      )}

      {etat === "scan" && <ScanneurQR onCode={envoyer} />}
      {etat !== "scan" && etat !== "envoi" && (
        <button type="button" className="btn-hero-primary pt-scan-btn" onClick={() => { setPreuve(null); setEtat("scan"); }}>
          <ScanLine size={20} /> {etat === "fini" ? "Scanner à nouveau" : "Scanner le QR code de pointage"}
        </button>
      )}
      {etat === "scan" && (
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setEtat("attente")}>Annuler</button>
      )}

      {file.length > 0 && (
        <div className="pt-file">
          <CloudOff size={18} />
          <div>
            <strong>{file.length} pointage{file.length > 1 ? "s" : ""} fait{file.length > 1 ? "s" : ""} sans Internet, en attente d&#39;envoi</strong>
            <span>{file.map((p) => `${p.devine.action === "depart" ? "Départ" : "Arrivée"} ${new Date(p.moment).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" })}`).join(" · ")}</span>
          </div>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={envoyerMaintenant} disabled={envoi}>
            {envoi ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />} Envoyer
          </button>
        </div>
      )}
      <p className="pt-hint">
        À l&#39;arrivée comme au départ, scannez le QR code de l&#39;affiche du centre (ou de la borne). Sans Internet, le pointage fonctionne aussi : il est envoyé plus tard, à l&#39;heure exacte du scan.
      </p>
    </div>
  );
}
