"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { BadgeCheck, CloudOff, Expand, QrCode, ScanFace, WifiOff } from "lucide-react";
import CodeQR from "@/components/qr/CodeQR";
import ScanneurQR from "@/components/qr/ScanneurQR";
import { createClient } from "@/lib/supabase/client";
import ResultatPointageCarte from "../ResultatPointage";
import { jetonBorne, pointerBadge, pointerBadgeDiffere, type ResultatPointage } from "../actions";

/* Passages lus sans Internet, gardés sur la borne jusqu'au retour de la connexion */
type PassageLocal = { id: string; code: string; moment: string; nom: string };
const CLE_FILE = "cefopexd.borne.file";
const lireFile = (): PassageLocal[] => { try { return JSON.parse(localStorage.getItem(CLE_FILE) || "[]"); } catch { return []; } };
const ecrireFile = (f: PassageLocal[]) => { try { localStorage.setItem(CLE_FILE, JSON.stringify(f.slice(-2000))); } catch { /* stockage plein */ } };

export type Passage = { id: string; profil_id: string | null; apprenant_id: string | null; arrivee: string | null; depart: string | null; retard_min: number; updated_at: string };

const hm = (d: string | null) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "");

/* =============================================
   BORNE : QR code tournant (anti-fraude), horloge, passages en direct,
   et mode « badge » où la caméra de la borne lit les badges personnels
   ============================================= */
export default function Borne({ noms, initiaux, jour }: { noms: Record<string, string>; initiaux: Passage[]; jour: string }) {
  const [mode, setMode] = useState<"qr" | "badge">("qr");
  const [jeton, setJeton] = useState("");
  const [reste, setReste] = useState(0);
  const [rotation, setRotation] = useState(30);
  const [erreur, setErreur] = useState("");
  const [maintenant, setMaintenant] = useState(() => new Date());
  const [passages, setPassages] = useState<Passage[]>(initiaux);
  const [dernier, setDernier] = useState<{ r?: ResultatPointage; erreur?: string; horsLigne?: { nom: string; heure: string } } | null>(null);
  const [horsLigne, setHorsLigne] = useState(false);
  const [file, setFile] = useState(0);
  const [origine, setOrigine] = useState("");
  const effacer = useRef(0);

  useEffect(() => { Promise.resolve().then(() => { setOrigine(window.location.origin); setFile(lireFile().length); }); }, []);

  // Envoi des passages gardés sans Internet (au retour de la connexion, puis toutes les 30 s)
  useEffect(() => {
    let enCours = false;
    const envoyer = async () => {
      if (enCours || !navigator.onLine) return;
      const f = lireFile();
      if (!f.length) return;
      enCours = true;
      try {
        for (const p of f) {
          let r;
          try { r = await pointerBadgeDiffere(p.id, p.code, p.moment); } catch { break; }
          if (r.attendre) break;
          ecrireFile(lireFile().filter((x) => x.id !== p.id)); // envoyé (ou refusé définitivement)
        }
      } finally {
        enCours = false;
        setFile(lireFile().length);
      }
    };
    envoyer();
    const t = window.setInterval(envoyer, 30000);
    window.addEventListener("online", envoyer);
    return () => { window.clearInterval(t); window.removeEventListener("online", envoyer); };
  }, []);

  // État de la connexion
  useEffect(() => {
    const maj = () => { if (!navigator.onLine) { setHorsLigne(true); setMode("badge"); } else setHorsLigne(false); };
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  // Jeton renouvelé à chaque fin de fenêtre
  useEffect(() => {
    let minuteur = 0;
    let arrete = false;
    const charger = async () => {
      let r: Awaited<ReturnType<typeof jetonBorne>>;
      try {
        r = await jetonBorne();
      } catch {
        // Internet coupé : le QR tournant ne peut pas être créé, la borne passe en lecture des badges
        if (arrete) return;
        setHorsLigne(true);
        setMode("badge");
        setErreur("Pas de connexion Internet.");
        minuteur = window.setTimeout(charger, 15000);
        return;
      }
      if (arrete) return;
      setHorsLigne(false);
      if (r.erreur || !r.jeton) {
        setErreur(r.erreur ?? "Jeton indisponible.");
        minuteur = window.setTimeout(charger, 10000);
        return;
      }
      setErreur("");
      setJeton(r.jeton);
      setRotation(r.rotation ?? 30);
      setReste(r.expire_dans ?? 30);
      minuteur = window.setTimeout(charger, Math.max(2, r.expire_dans ?? 30) * 1000 + 300);
    };
    charger();
    return () => {
      arrete = true;
      window.clearTimeout(minuteur);
    };
  }, []);

  // Horloge et compte à rebours
  useEffect(() => {
    const t = window.setInterval(() => {
      setMaintenant(new Date());
      setReste((r) => Math.max(0, r - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // Passages en direct
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("borne-pointages")
      .on("postgres_changes", { event: "*", schema: "public", table: "pointages", filter: `jour=eq.${jour}` }, (payload) => {
        const p = payload.new as Passage;
        if (!p?.id) return;
        setPassages((liste) => [p, ...liste.filter((x) => x.id !== p.id)].slice(0, 200));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [jour]);

  const lireBadge = useCallback(async (code: string) => {
    const garder = () => {
      // Sans Internet : le passage est gardé avec son heure exacte
      if (!code.startsWith("CFX1.")) { setDernier({ erreur: "Badge non reconnu." }); return; }
      const moment = new Date();
      const nom = noms[code.split(".")[2] ?? ""] || "Membre du centre";
      ecrireFile([...lireFile(), { id: crypto.randomUUID(), code, moment: moment.toISOString(), nom }]);
      setFile(lireFile().length);
      setHorsLigne(true);
      setDernier({ horsLigne: { nom, heure: moment.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) } });
    };
    let r: Awaited<ReturnType<typeof pointerBadge>> | null = null;
    if (navigator.onLine) {
      try { r = await pointerBadge(code); } catch { r = null; }
    }
    if (r) setDernier(r.ok ? { r: r.ok } : { erreur: r.erreur });
    else garder();
    navigator.vibrate?.(!r || r.ok ? 80 : [200, 80, 200]);
    window.clearTimeout(effacer.current);
    effacer.current = window.setTimeout(() => setDernier(null), 6000);
  }, [noms]);

  const stats = useMemo(() => ({
    arrivees: passages.filter((p) => p.arrivee).length,
    retards: passages.filter((p) => p.retard_min > 0).length,
    departs: passages.filter((p) => p.depart).length,
  }), [passages]);

  const pleinEcran = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const lien = origine && jeton ? `${origine}/pointage/scan?c=${jeton}` : "";

  return (
    <div className="pt-borne">
      <header className="pt-borne-head">
        <span className="pt-borne-logo"><Image src="/logo-cefopexd.png" alt="CeFoPExD" fill sizes="200px" style={{ objectFit: "contain", objectPosition: "left center" }} /></span>
        <div className="pt-borne-clock">
          <strong>{maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Africa/Lome" })}</strong>
          <span>{maintenant.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lome" })}</span>
        </div>
        <div className="pt-borne-tools">
          <button type="button" className={mode === "qr" ? "is-active" : ""} onClick={() => setMode("qr")}><QrCode size={16} /> QR à scanner</button>
          <button type="button" className={mode === "badge" ? "is-active" : ""} onClick={() => setMode("badge")}><ScanFace size={16} /> Lire les badges</button>
          <button type="button" onClick={pleinEcran} aria-label="Plein écran"><Expand size={16} /></button>
        </div>
      </header>

      {(horsLigne || file > 0) && (
        <div className="pt-borne-hl" role="status">
          {horsLigne ? <WifiOff size={18} /> : <CloudOff size={18} />}
          <span>
            {horsLigne ? "Pas d'Internet : présentez votre badge (ou scannez l'affiche avec votre téléphone). Les passages sont gardés sur la borne." : "Connexion revenue : envoi des passages gardés…"}
            {file > 0 && <b> {file} passage{file > 1 ? "s" : ""} en attente d&#39;envoi.</b>}
          </span>
        </div>
      )}
      <div className="pt-borne-body">
        <section className="pt-borne-stage">
          {mode === "qr" ? (
            <>
              <h1>Pointage — arrivée et départ</h1>
              <p>Scannez ce QR code avec votre téléphone connecté à votre compte CeFoPExD.</p>
              <div className="pt-borne-qr">
                {lien ? <CodeQR valeur={lien} taille={340} label="QR code de pointage" /> : <div className="pt-borne-wait">{erreur || "Préparation du QR code…"}</div>}
              </div>
              <div className="pt-borne-timer" aria-hidden><span style={{ width: `${(reste / rotation) * 100}%` }} /></div>
              <small>Le QR code change toutes les {rotation} secondes : une photo ne permet pas de pointer à distance.</small>
            </>
          ) : (
            <>
              <h1>Présentez votre badge</h1>
              <p>Placez le QR code de votre badge devant la caméra.</p>
              <div className="pt-borne-cam"><ScanneurQR onCode={lireBadge} face="user" pause={4000} /></div>
              {dernier?.horsLigne ? (
                <div className="pt-result is-offline is-compact" role="status">
                  <WifiOff size={26} />
                  <strong>{dernier.horsLigne.nom} — passage à {dernier.horsLigne.heure}</strong>
                  <p>Gardé sur la borne (pas d&#39;Internet) : il sera envoyé automatiquement au retour de la connexion.</p>
                </div>
              ) : dernier && <ResultatPointageCarte r={dernier.r} erreur={dernier.erreur} />}
            </>
          )}
        </section>

        <aside className="pt-borne-feed">
          <div className="pt-borne-stats">
            <div><strong>{stats.arrivees}</strong><span>arrivées</span></div>
            <div className="is-late"><strong>{stats.retards}</strong><span>retards</span></div>
            <div><strong>{stats.departs}</strong><span>départs</span></div>
          </div>
          <h2><BadgeCheck size={16} /> Derniers passages</h2>
          <ul>
            {passages.length === 0 && <li className="g-empty">Aucun passage pour le moment.</li>}
            {passages.slice(0, 14).map((p) => {
              const nom = noms[p.apprenant_id ?? ""] || noms[p.profil_id ?? ""] || "Membre";
              const depart = !!p.depart;
              return (
                <li key={p.id} className={depart ? "is-out" : p.retard_min > 0 ? "is-late" : "is-ok"}>
                  <strong>{nom}</strong>
                  <span>
                    {depart ? `Départ ${hm(p.depart)}` : `Arrivée ${hm(p.arrivee)}`}
                    {!depart && p.retard_min > 0 ? ` · retard ${p.retard_min} min` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
