"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImageUp, RefreshCw, RotateCcw, SwitchCamera, Check } from "lucide-react";

/* =============================================
   PRISE DE PHOTO GUIDÉE
   - « visage » : caméra de face, cadre ovale, pour le selfie
   - « carte »  : caméra arrière, cadre au format d'une carte (85,6 × 54 mm)
   La photo est recadrée sur le cadre et allégée (JPEG) avant l'envoi.
   Si la caméra n'est pas accessible : appareil photo du téléphone ou image.
   ============================================= */
export type Photo = { blob: Blob; url: string };
type Mode = "visage" | "carte";

const RATIO: Record<Mode, number> = { visage: 3 / 4, carte: 85.6 / 54 };
const TAILLE_MAX: Record<Mode, number> = { visage: 900, carte: 1400 };

/* Cadre centré (en fractions de l'image) : même calcul pour l'affichage et le recadrage */
function cadre(mode: Mode, vw: number, vh: number) {
  const r = RATIO[mode];
  let w = vw * (mode === "carte" ? 0.9 : 0.7);
  let h = w / r;
  const hMax = vh * (mode === "carte" ? 0.8 : 0.86);
  if (h > hMax) { h = hMax; w = h * r; }
  return { x: (vw - w) / 2 / vw, y: (vh - h) / 2 / vh, w: w / vw, h: h / vh };
}

function versJpeg(source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, max: number): Promise<Photo> {
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext("2d")!.drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok({ blob: b, url: URL.createObjectURL(b) }) : ko(new Error("Photo illisible."))), "image/jpeg", 0.82));
}

export default function Capture({ mode, titre, consigne, onValider, photo: initiale }: {
  mode: Mode; titre: string; consigne: string; onValider: (p: Photo) => void; photo?: Photo | null;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const [face, setFace] = useState<"user" | "environment">(mode === "visage" ? "user" : "environment");
  const [etat, setEtat] = useState<"demarrage" | "pret" | "indispo">("demarrage");
  const [dims, setDims] = useState({ w: 3, h: 4 });
  const [photo, setPhoto] = useState<Photo | null>(initiale ?? null);
  const [compte, setCompte] = useState(0);

  const arreter = useCallback(() => {
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
  }, []);

  useEffect(() => {
    if (photo) { arreter(); return; }
    let annule = false;
    (async () => {
      setEtat("demarrage");
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("indispo");
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: face }, width: { ideal: mode === "carte" ? 1920 : 1280 }, height: { ideal: mode === "carte" ? 1080 : 720 } },
          audio: false,
        });
        if (annule) { s.getTracks().forEach((t) => t.stop()); return; }
        arreter();
        flux.current = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play().catch(() => undefined);
        setEtat("pret");
      } catch {
        if (!annule) setEtat("indispo");
      }
    })();
    return () => { annule = true; arreter(); };
  }, [face, mode, photo, arreter]);

  const prendre = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const f = cadre(mode, v.videoWidth, v.videoHeight);
    const p = await versJpeg(v, f.x * v.videoWidth, f.y * v.videoHeight, f.w * v.videoWidth, f.h * v.videoHeight, TAILLE_MAX[mode]);
    setPhoto(p);
  };

  // Minuteur de 3 s : pratique pour un selfie tenu à bout de bras
  const minuteur = () => {
    setCompte(3);
    let n = 3;
    const t = window.setInterval(() => {
      n -= 1;
      setCompte(n);
      if (n <= 0) { window.clearInterval(t); void prendre(); }
    }, 1000);
  };

  const depuisFichier = async (f: File | undefined) => {
    if (!f) return;
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.src = url;
    await img.decode().catch(() => undefined);
    const p = await versJpeg(img, 0, 0, img.naturalWidth, img.naturalHeight, TAILLE_MAX[mode]);
    URL.revokeObjectURL(url);
    setPhoto(p);
  };

  const f = cadre(mode, dims.w, dims.h);

  return (
    <div className={`vi-capture is-${mode}`}>
      <div className="vi-capture-tete">
        <strong>{titre}</strong>
        <span>{consigne}</span>
      </div>

      {photo ? (
        <div className="vi-apercu">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt={titre} />
          <div className="vi-boutons">
            <button type="button" className="vi-btn is-clair" onClick={() => setPhoto(null)}><RotateCcw size={18} /> Reprendre</button>
            <button type="button" className="vi-btn" onClick={() => onValider(photo)}><Check size={18} /> Valider la photo</button>
          </div>
        </div>
      ) : (
        <>
          <div className="vi-video" style={{ aspectRatio: `${dims.w} / ${dims.h}` }}>
            <video
              ref={video} playsInline muted autoPlay
              className={face === "user" ? "is-miroir" : ""}
              onLoadedMetadata={(e) => setDims({ w: e.currentTarget.videoWidth || 3, h: e.currentTarget.videoHeight || 4 })}
            />
            {etat === "pret" && (
              <div className={`vi-cadre is-${mode}`} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%` }} aria-hidden>
                {mode === "carte" && <><i /><i /><i /><i /></>}
              </div>
            )}
            {etat === "demarrage" && <p className="vi-video-info"><RefreshCw size={18} className="spin" /> Ouverture de la caméra…</p>}
            {etat === "indispo" && (
              <p className="vi-video-info">Caméra non accessible dans ce navigateur. Utilisez le bouton « Appareil photo » ci-dessous.</p>
            )}
            {compte > 0 && <span className="vi-compte">{compte}</span>}
          </div>
          <div className="vi-boutons">
            {etat === "pret" && (
              <>
                <button type="button" className="vi-btn is-clair vi-btn-rond" onClick={() => setFace((x) => (x === "user" ? "environment" : "user"))} aria-label="Changer de caméra" title="Changer de caméra (face / arrière)">
                  <SwitchCamera size={20} />
                </button>
                <button type="button" className="vi-btn vi-btn-declencheur" onClick={prendre} disabled={compte > 0}><Camera size={20} /> Prendre la photo</button>
                {mode === "visage" && <button type="button" className="vi-btn is-clair" onClick={minuteur} disabled={compte > 0}>3 s</button>}
              </>
            )}
          </div>
          <label className="vi-fichier">
            <ImageUp size={17} /> {etat === "indispo" ? "Appareil photo du téléphone" : "Ou utiliser l'appareil photo du téléphone"}
            <input type="file" accept="image/*" capture={mode === "visage" ? "user" : "environment"} onChange={(e) => depuisFichier(e.target.files?.[0])} />
          </label>
        </>
      )}
    </div>
  );
}
