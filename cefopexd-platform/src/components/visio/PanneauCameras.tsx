"use client";

import { useCallback, useState } from "react";
import QRCode from "qrcode";
import type { Participant } from "livekit-client";
import { Check, Copy, Laptop, Loader2, Plus, Presentation, QrCode, Radio, Smartphone, Trash2, Unplug } from "lucide-react";
import { estCamera, estStudio, useSalle } from "./contexte";
import RegieCamera from "./RegieCamera";

const EMPLACEMENTS = [1, 2, 3, 4, 5, 6, 7, 8];
type Entree = { id: string; nom: string; type: "rtmp" | "whip"; url: string; cle: string; etat: number };

function Copier({ texte, libelle }: { texte: string; libelle: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="lv-mini-btn" onClick={async () => { await navigator.clipboard?.writeText(texte).catch(() => {}); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      {ok ? <Check size={13} /> : <Copy size={13} />} {ok ? "Copié" : libelle}
    </button>
  );
}

/* =============================================
   CAMÉRAS ET STUDIO (animateurs)
   - jusqu'à 8 caméras : téléphone Android, iPhone, tablette (QR code à scanner),
     ou une caméra de cet ordinateur : webcam USB, carte de capture HDMI, OBS Virtual Camera
   - studio : diffusion depuis OBS, vMix ou une régie (RTMP / WHIP)
   ============================================= */
export default function PanneauCameras({ participants }: { participants: Participant[] }) {
  const c = useSalle();
  const [qr, setQr] = useState<Record<number, { lien: string; image: string }>>({});
  const [charge, setCharge] = useState<number | null>(null);
  const [entrees, setEntrees] = useState<Entree[] | null>(null);
  const [studioCharge, setStudioCharge] = useState(false);
  const [erreur, setErreur] = useState("");

  const connectee = (n: number) => participants.find((p) => estCamera(p) && p.identity === `camera-${n}`);
  const studios = participants.filter(estStudio);

  const generer = async (n: number) => {
    setCharge(n);
    setErreur("");
    try {
      const r = await fetch("/api/livekit/camera", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: c.session, emplacement: n }) });
      const d = (await r.json()) as { lien?: string; erreur?: string };
      if (!r.ok || !d.lien) throw new Error(d.erreur ?? "Lien impossible.");
      const image = await QRCode.toDataURL(d.lien, { errorCorrectionLevel: "M", margin: 2, width: 360, color: { dark: "#050B47", light: "#FFFFFF" } });
      setQr((q) => ({ ...q, [n]: { lien: d.lien!, image } }));
      return d.lien;
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Lien impossible.");
    } finally {
      setCharge(null);
    }
  };

  const surCetOrdinateur = async (n: number) => {
    const lien = qr[n]?.lien ?? (await generer(n));
    if (lien) window.open(lien, `camera-${n}`, "width=520,height=820");
  };

  const studio = useCallback(async (action: "liste" | "creer" | "supprimer", type?: "rtmp" | "whip", id?: string) => {
    setStudioCharge(true);
    setErreur("");
    try {
      const r = await fetch("/api/livekit/studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: c.session, action, type, id }) });
      const d = (await r.json()) as { entrees?: Entree[]; erreur?: string };
      if (!r.ok) throw new Error(d.erreur ?? "Studio indisponible.");
      setEntrees(d.entrees ?? []);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Studio indisponible.");
    } finally {
      setStudioCharge(false);
    }
  }, [c.session]);

  return (
    <div className="lv-cams">
      <p className="lv-cams-aide">
        <Smartphone size={15} /> Scannez un QR code avec l&#39;appareil photo d&#39;un téléphone ou d&#39;un iPhone : il devient une caméra de la salle.
        Clic droit sur sa vignette pour l&#39;afficher en grand pour tous.
      </p>
      {erreur && <p className="form-error" role="alert">{erreur}</p>}

      <div className="lv-cams-grille">
        {EMPLACEMENTS.map((n) => {
          const p = connectee(n);
          const code = qr[n];
          return (
            <div key={n} className={`lv-cam ${p ? "is-connectee" : ""}`}>
              <header><strong>Caméra {n}</strong><span>{p ? "● Connectée" : "Libre"}</span></header>
              {p ? (
                <>
                  <RegieCamera p={p} />
                  <div className="lv-cam-actions">
                    <button type="button" className="lv-mini-btn" onClick={() => c.moderer("projecteur", p.identity)}><Presentation size={13} /> En grand pour tous</button>
                    <button type="button" className="lv-mini-btn is-danger" onClick={() => c.moderer("refuser", p.identity)}><Unplug size={13} /> Déconnecter</button>
                  </div>
                </>
              ) : code ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={code.image} alt={`QR code de la caméra ${n}`} className="lv-cam-qr" />
                  <div className="lv-cam-actions">
                    <Copier texte={code.lien} libelle="Copier le lien" />
                    <button type="button" className="lv-mini-btn" onClick={() => surCetOrdinateur(n)}><Laptop size={13} /> Cet ordinateur</button>
                  </div>
                </>
              ) : (
                <div className="lv-cam-actions">
                  <button type="button" className="lv-mini-btn is-principal" onClick={() => generer(n)} disabled={charge === n}>
                    {charge === n ? <Loader2 size={13} className="spin" /> : <QrCode size={13} />} QR code téléphone
                  </button>
                  <button type="button" className="lv-mini-btn" onClick={() => surCetOrdinateur(n)} title="Webcam USB, carte HDMI ou OBS Virtual Camera">
                    <Laptop size={13} /> USB / HDMI / OBS
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <section className="lv-studio">
        <h3><Radio size={15} /> Studio : OBS, vMix, régie vidéo</h3>
        <p className="lv-cams-aide">
          <b>Carte de capture HDMI ou OBS Virtual Camera :</b> elles apparaissent comme une webcam. Choisissez-les dans <i>Paramètres → Caméra</i>, ou en « USB / HDMI / OBS » ci-dessus.
          <br /><b>Diffusion OBS :</b> créez une entrée, puis dans OBS : <i>Paramètres → Stream → Service « Personnalisé »</i>, collez le serveur et la clé, et lancez « Démarrer le streaming ».
        </p>
        {entrees === null ? (
          <button type="button" className="lv-mini-btn" onClick={() => studio("liste")} disabled={studioCharge}>
            {studioCharge ? <Loader2 size={13} className="spin" /> : <Radio size={13} />} Afficher les entrées studio
          </button>
        ) : (
          <>
            {entrees.map((e) => (
              <div key={e.id} className="lv-studio-entree">
                <header>
                  <strong>{e.nom} · {e.type.toUpperCase()}</strong>
                  <span>{studios.length > 0 ? "● En direct" : "En attente du flux"}</span>
                  <button type="button" onClick={() => window.confirm("Supprimer cette entrée studio ?") && studio("supprimer", undefined, e.id)} aria-label="Supprimer"><Trash2 size={14} /></button>
                </header>
                <label>Serveur<code>{e.url}</code><Copier texte={e.url} libelle="Copier" /></label>
                {e.cle && <label>Clé de stream<code>{"•".repeat(12)}</code><Copier texte={e.cle} libelle="Copier la clé" /></label>}
              </div>
            ))}
            {entrees.length < 2 && (
              <div className="lv-cam-actions">
                <button type="button" className="lv-mini-btn is-principal" onClick={() => studio("creer", "rtmp")} disabled={studioCharge}><Plus size={13} /> Entrée RTMP (OBS)</button>
                <button type="button" className="lv-mini-btn" onClick={() => studio("creer", "whip")} disabled={studioCharge}><Plus size={13} /> Entrée WHIP (faible latence)</button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
