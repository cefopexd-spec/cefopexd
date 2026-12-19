"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Crop, ImageUp, RefreshCw, RotateCcw, SwitchCamera, Check } from "lucide-react";
import { cadragePortrait, chargerDetecteur, conseilVisage, detecterVisages, luminosite, type Boite } from "@/lib/visage";
import Recadrage from "./Recadrage";

/* =============================================
   PRISE DE PHOTO GUIDÉE + RECADRAGE
   - « visage » : caméra de face, détection du visage en direct (conseils, ovale vert),
     photo automatique quand tout est bon, puis cadrage portrait 3:4 ajustable
   - « carte »  : caméra arrière, cadre au format de la pièce choisie, puis
     recadrage des 4 coins (pièce redressée même prise de biais)
   Si la caméra n'est pas accessible : appareil photo du téléphone ou image.
   ============================================= */
export type Photo = { blob: Blob; url: string };
type Mode = "visage" | "carte";
type Point = { x: number; y: number };

/* Cadre affiché sur la vidéo (fractions) selon le format */
function cadre(ratio: number, vw: number, vh: number, mode: Mode) {
  let w = vw * (mode === "carte" ? 0.9 : 0.62);
  let h = w / ratio;
  const hMax = vh * (mode === "carte" ? 0.82 : 0.84);
  if (h > hMax) { h = hMax; w = h * ratio; }
  return { x: (vw - w) / 2 / vw, y: (vh - h) / 2 / vh, w: w / vw, h: h / vh };
}
const coinsDuCadre = (f: { x: number; y: number; w: number; h: number }): Point[] => [
  { x: f.x, y: f.y }, { x: f.x + f.w, y: f.y }, { x: f.x + f.w, y: f.y + f.h }, { x: f.x, y: f.y + f.h },
];

/* Image complète (allégée) prise sur la vidéo ou un fichier */
function instantane(source: CanvasImageSource, w: number, h: number, max = 2000): Promise<string> {
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob((b) => ok(URL.createObjectURL(b!)), "image/jpeg", 0.92));
}

export default function Capture({ mode, titre, consigne, ratio, onValider, photo: initiale }: {
  mode: Mode; titre: string; consigne: string; ratio: number | null; onValider: (p: Photo) => void; photo?: Photo | null;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const derniereBoite = useRef<Boite | undefined>(undefined);
  const bonDepuis = useRef(0);
  const [face, setFace] = useState<"user" | "environment">(mode === "visage" ? "user" : "environment");
  const [etat, setEtat] = useState<"demarrage" | "pret" | "indispo">("demarrage");
  const [dims, setDims] = useState({ w: 3, h: 4 });
  const [photo, setPhoto] = useState<Photo | null>(initiale ?? null);
  const [brute, setBrute] = useState<{ url: string; coins: Point[] } | null>(null);
  const [conseil, setConseil] = useState<{ ok: boolean; texte: string } | null>(null);
  const [auto, setAuto] = useState(0); // progression de la photo automatique (0 → 1)
  const formatCadre = ratio ?? 1.45;
  const formatVue = mode === "visage" ? 0.75 : formatCadre;

  const arreter = useCallback(() => {
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
  }, []);

  // Caméra
  useEffect(() => {
    if (photo || brute) { arreter(); return; }
    let annule = false;
    (async () => {
      setEtat("demarrage");
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("indispo");
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: face }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
  }, [face, mode, photo, brute, arreter]);

  const prendre = useCallback(async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    const url = await instantane(v, vw, vh);
    const coins = mode === "visage"
      ? cadragePortrait(derniereBoite.current, vw, vh)
      : coinsDuCadre(cadre(formatCadre, vw, vh, mode));
    setBrute({ url, coins });
  }, [mode, formatCadre]);

  // Visage : détection en direct, conseils et photo automatique
  useEffect(() => {
    if (mode !== "visage" || etat !== "pret" || photo || brute) return;
    void chargerDetecteur();
    let actif = true;
    let minuterie = 0;
    const tour = async () => {
      const v = video.current;
      if (!actif || !v || !v.videoWidth) { minuterie = window.setTimeout(tour, 300); return; }
      const boites = await detecterVisages(v);
      if (boites) derniereBoite.current = boites.length === 1 ? boites[0] : undefined;
      const c = conseilVisage(boites, v.videoWidth, v.videoHeight, luminosite(v, boites?.[0], v.videoWidth, v.videoHeight));
      if (!actif) return;
      setConseil(boites === null ? null : c);
      if (c.ok && boites) {
        bonDepuis.current ||= performance.now();
        const p = Math.min(1, (performance.now() - bonDepuis.current) / 1600);
        setAuto(p);
        if (p >= 1) { bonDepuis.current = 0; setAuto(0); void prendre(); return; }
      } else { bonDepuis.current = 0; setAuto(0); }
      minuterie = window.setTimeout(tour, 180);
    };
    tour();
    return () => { actif = false; window.clearTimeout(minuterie); };
  }, [mode, etat, photo, brute, prendre]);

  const depuisFichier = async (f: File | undefined) => {
    if (!f) return;
    const img = new Image();
    const src = URL.createObjectURL(f);
    img.src = src;
    await img.decode().catch(() => undefined);
    const url = await instantane(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(src);
    let coins: Point[];
    if (mode === "visage") {
      const i2 = new Image(); i2.src = url; await i2.decode().catch(() => undefined);
      const boites = await detecterVisages(i2);
      coins = cadragePortrait(boites?.[0], i2.naturalWidth, i2.naturalHeight);
    } else {
      coins = [{ x: 0.05, y: 0.05 }, { x: 0.95, y: 0.05 }, { x: 0.95, y: 0.95 }, { x: 0.05, y: 0.95 }];
    }
    setBrute({ url, coins });
  };

  const f = cadre(formatVue, dims.w, dims.h, mode);

  return (
    <div className={`vi-capture is-${mode}`}>
      <div className="vi-capture-tete">
        <strong>{titre}</strong>
        <span>{brute ? (mode === "visage" ? "Ajustez le cadre : le visage entier, du haut de la tête au menton, bien au centre." : "Ajustez les 4 coins sur les bords de la pièce.") : consigne}</span>
      </div>

      {brute ? (
        <Recadrage
          key={brute.url}
          source={brute.url}
          coinsDepart={brute.coins}
          ratio={mode === "visage" ? 0.75 : ratio}
          onReprendre={() => setBrute(null)}
          onValider={(p) => { setBrute(null); setPhoto(p); onValider(p); }}
        />
      ) : photo ? (
        <div className="vi-apercu">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt={titre} />
          <div className="vi-boutons">
            <button type="button" className="vi-btn is-clair" onClick={() => setPhoto(null)}><RotateCcw size={18} /> Reprendre</button>
            <button type="button" className="vi-btn" onClick={() => onValider(photo)}><Check size={18} /> Garder cette photo</button>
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
              <div
                className={`vi-cadre is-${mode} ${conseil?.ok ? "is-ok" : conseil ? "is-ko" : ""}`}
                style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, ["--auto" as string]: auto }}
                aria-hidden
              >
                {mode === "carte" && <><i /><i /><i /><i /></>}
              </div>
            )}
            {etat === "pret" && mode === "visage" && conseil && (
              <p className={`vi-conseil ${conseil.ok ? "is-ok" : ""}`} role="status">{conseil.texte}{conseil.ok && auto > 0 ? " · photo automatique…" : ""}</p>
            )}
            {etat === "demarrage" && <p className="vi-video-info"><RefreshCw size={18} className="spin" /> Ouverture de la caméra…</p>}
            {etat === "indispo" && <p className="vi-video-info">Caméra non accessible dans ce navigateur. Utilisez le bouton « Appareil photo » ci-dessous.</p>}
          </div>
          <div className="vi-boutons">
            {etat === "pret" && (
              <>
                <button type="button" className="vi-btn is-clair vi-btn-rond" onClick={() => setFace((x) => (x === "user" ? "environment" : "user"))} aria-label="Changer de caméra" title="Changer de caméra (face / arrière)">
                  <SwitchCamera size={20} />
                </button>
                <button type="button" className="vi-btn vi-btn-declencheur" onClick={prendre}><Camera size={20} /> Prendre la photo</button>
              </>
            )}
          </div>
          <label className="vi-fichier">
            {etat === "indispo" ? <ImageUp size={17} /> : <Crop size={17} />} {etat === "indispo" ? "Appareil photo du téléphone" : "Ou utiliser l'appareil photo du téléphone"}
            <input type="file" accept="image/*" capture={mode === "visage" ? "user" : "environment"} onChange={(e) => depuisFichier(e.target.files?.[0])} />
          </label>
        </>
      )}
    </div>
  );
}
