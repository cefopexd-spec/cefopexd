"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Camera, Loader2, Smartphone, SlidersHorizontal, X } from "lucide-react";

/* =============================================
   MON TÉLÉPHONE DANS LA SALLE
   - « Caméra » : le téléphone filme et devient ma caméra dans la salle
     (pour tous les participants admis qui ont la parole, étudiants compris)
   - « Contrôle » : la salle s'ouvre sur le téléphone (même compte) pour
     tout piloter depuis là : micros, caméras, salle d'attente, partage…
   ============================================= */
type Onglet = "camera" | "controle";

export default function Telephone({ session, identite, peutCamera, membre, animateur, ouvert, onFermer }: {
  session: string; identite: string; peutCamera: boolean; membre: boolean; animateur: boolean;
  ouvert: Onglet; onFermer: () => void;
}) {
  const [onglet, setOnglet] = useState<Onglet>(ouvert);
  const [qr, setQr] = useState<Partial<Record<Onglet, string>>>({});
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(false);

  useEffect(() => {
    if (qr[onglet]) return;
    let annule = false;
    const preparer = async () => {
      setCharge(true);
      setErreur("");
      try {
        let lien: string;
        if (onglet === "controle") {
          lien = window.location.href.split("#")[0];
        } else {
          const r = await fetch("/api/livekit/camera", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session, perso: true, identite }),
          });
          const d = (await r.json().catch(() => ({}))) as { lien?: string; erreur?: string };
          if (!r.ok || !d.lien) throw new Error(d.erreur ?? "QR code impossible.");
          lien = d.lien;
        }
        const image = await QRCode.toDataURL(lien, { errorCorrectionLevel: "M", margin: 2, width: 360, color: { dark: "#050B47", light: "#FFFFFF" } });
        if (!annule) setQr((q) => ({ ...q, [onglet]: image }));
      } catch (e) {
        if (!annule) setErreur(e instanceof Error ? e.message : "QR code impossible.");
      } finally {
        if (!annule) setCharge(false);
      }
    };
    void preparer();
    return () => { annule = true; };
  }, [onglet, qr, session, identite]);

  return (
    <div className="lv-menu-voile" role="dialog" aria-label="Mon téléphone" onClick={onFermer}>
      <div className="lv-demande vz-tel" onClick={(e) => e.stopPropagation()}>
        <header>
          <strong><Smartphone size={17} /> Mon téléphone</strong>
          <button type="button" onClick={onFermer} aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="vz-tel-onglets">
          {peutCamera && (
            <button type="button" className={onglet === "camera" ? "is-on" : ""} onClick={() => setOnglet("camera")}><Camera size={14} /> Comme caméra</button>
          )}
          {membre && (
            <button type="button" className={onglet === "controle" ? "is-on" : ""} onClick={() => setOnglet("controle")}><SlidersHorizontal size={14} /> {animateur ? "Contrôler la salle" : "Ouvrir la salle"}</button>
          )}
        </div>
        {erreur ? (
          <p className="form-error" role="alert">{erreur}</p>
        ) : charge || !qr[onglet] ? (
          <p className="vz-tel-charge"><Loader2 size={22} className="spin" /> Préparation du QR code…</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr[onglet]} alt="QR code à scanner avec le téléphone" className="vz-tel-qr" />
        )}
        <ol className="vz-tel-etapes">
          {onglet === "camera" ? (
            <>
              <li>Ouvrez l&#39;appareil photo du téléphone et visez ce QR code.</li>
              <li>Touchez le lien qui apparaît, puis autorisez la caméra.</li>
              <li>Le téléphone filme : tout le monde vous voit avec cette image. Gardez cette page ouverte ici.</li>
            </>
          ) : (
            <>
              <li>Scannez ce QR code avec l&#39;appareil photo du téléphone.</li>
              <li>Connectez-vous avec le même compte si le site le demande.</li>
              <li>{animateur
                ? "Vous pilotez la salle depuis le téléphone : admettre, couper les micros, les caméras, donner la parole, partager…"
                : "Vous suivez la salle sur le téléphone, avec votre caméra et votre micro."}</li>
            </>
          )}
        </ol>
      </div>
    </div>
  );
}
