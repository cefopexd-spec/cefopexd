"use client";

import { useRef, useState } from "react";
import { Check, Maximize2, RotateCcw, RotateCw } from "lucide-react";
import type { Photo } from "./Capture";

/* =============================================
   RECADRAGE À LA MAIN D'UNE PIÈCE D'IDENTITÉ
   On place les 4 coins sur les bords de la pièce (même photographiée de biais) :
   l'image est redressée et remise d'aplomb au format de la pièce choisie.
   ============================================= */
type Point = { x: number; y: number }; // en fractions de l'image (0 → 1)

/* Homographie : coefficients qui envoient le rectangle de sortie sur le quadrilatère choisi */
function homographie(src: Point[], w: number, h: number) {
  const dst = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = dst[i];
    const { x: u, y: v } = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Élimination de Gauss
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/* Image redressée (interpolation bilinéaire), en JPEG */
async function redresser(img: HTMLImageElement, coins: Point[], ratio: number | null): Promise<Photo> {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const px = coins.map((c) => ({ x: c.x * iw, y: c.y * ih }));
  const largeur = Math.max(distance(px[0], px[1]), distance(px[3], px[2]));
  const hauteur = Math.max(distance(px[0], px[3]), distance(px[1], px[2]));
  let W = Math.min(1600, Math.round(largeur));
  let H = Math.round(ratio ? W / ratio : W * (hauteur / largeur));
  if (H > 1600) { W = Math.round(W * (1600 / H)); H = 1600; }

  const source = document.createElement("canvas");
  source.width = iw; source.height = ih;
  const sctx = source.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0);
  const s = sctx.getImageData(0, 0, iw, ih).data;

  const sortie = document.createElement("canvas");
  sortie.width = W; sortie.height = H;
  const octx = sortie.getContext("2d")!;
  const out = octx.createImageData(W, H);
  const [a, b, c, d, e, f, g, h] = homographie(px, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const z = g * x + h * y + 1;
      const u = (a * x + b * y + c) / z;
      const v = (d * x + e * y + f) / z;
      const o = (y * W + x) * 4;
      if (u < 0 || v < 0 || u >= iw - 1 || v >= ih - 1) { out.data[o] = out.data[o + 1] = out.data[o + 2] = 255; out.data[o + 3] = 255; continue; }
      const x0 = Math.floor(u), y0 = Math.floor(v), dx = u - x0, dy = v - y0;
      const i00 = (y0 * iw + x0) * 4, i10 = i00 + 4, i01 = i00 + iw * 4, i11 = i01 + 4;
      for (let k = 0; k < 3; k++) {
        out.data[o + k] = (s[i00 + k] * (1 - dx) + s[i10 + k] * dx) * (1 - dy) + (s[i01 + k] * (1 - dx) + s[i11 + k] * dx) * dy;
      }
      out.data[o + 3] = 255;
    }
  }
  octx.putImageData(out, 0, 0);
  return new Promise((ok, ko) => sortie.toBlob((bl) => (bl ? ok({ blob: bl, url: URL.createObjectURL(bl) }) : ko(new Error("Recadrage impossible."))), "image/jpeg", 0.9));
}

/* Image tournée d'un quart de tour */
async function tourner(url: string, sens: 1 | -1): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalHeight; c.height = img.naturalWidth;
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((sens * Math.PI) / 2);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return new Promise((ok) => c.toBlob((b) => ok(URL.createObjectURL(b!)), "image/jpeg", 0.92));
}

export default function Recadrage({ source, coinsDepart, ratio, onValider, onReprendre }: {
  source: string; coinsDepart: Point[]; ratio: number | null; onValider: (p: Photo) => void; onReprendre: () => void;
}) {
  const [url, setUrl] = useState(source);
  const [coins, setCoins] = useState<Point[]>(coinsDepart);
  const [glisse, setGlisse] = useState<number | null>(null);
  const [travail, setTravail] = useState(false);
  const zone = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);


  const position = (e: React.PointerEvent): Point => {
    const r = zone.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const bouger = (e: React.PointerEvent) => {
    if (glisse === null) return;
    const p = position(e);
    setCoins((c) => c.map((x, i) => (i === glisse ? p : x)));
  };

  const pivoter = async (sens: 1 | -1) => {
    setUrl(await tourner(url, sens));
    setCoins([{ x: 0.06, y: 0.06 }, { x: 0.94, y: 0.06 }, { x: 0.94, y: 0.94 }, { x: 0.06, y: 0.94 }]);
  };

  const valider = async () => {
    if (!image.current) return;
    setTravail(true);
    try { onValider(await redresser(image.current, coins, ratio)); } finally { setTravail(false); }
  };

  const pts = coins.map((c) => `${c.x * 100},${c.y * 100}`).join(" ");

  return (
    <div className="vi-recadrage">
      <p className="vi-recadrage-aide"><Maximize2 size={15} /> Faites glisser les <b>4 coins jaunes</b> sur les coins de la pièce, puis validez : l&#39;image est redressée automatiquement.</p>
      <div
        ref={zone}
        className="vi-recadrage-zone"
        onPointerMove={bouger}
        onPointerUp={() => setGlisse(null)}
        onPointerCancel={() => setGlisse(null)}
        onPointerLeave={() => setGlisse(null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={image} src={url} alt="Pièce à recadrer" draggable={false} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <mask id="vi-masque">
              <rect width="100" height="100" fill="white" />
              <polygon points={pts} fill="black" />
            </mask>
          </defs>
          <rect width="100" height="100" fill="rgba(5,11,71,0.55)" mask="url(#vi-masque)" />
          <polygon points={pts} fill="none" stroke="#FFC93C" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        </svg>
        {coins.map((c, i) => (
          <button
            key={i}
            type="button"
            className={`vi-coin ${glisse === i ? "is-actif" : ""}`}
            style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
            aria-label={["Coin haut gauche", "Coin haut droit", "Coin bas droit", "Coin bas gauche"][i]}
            onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); setGlisse(i); }}
          />
        ))}
      </div>
      <div className="vi-boutons">
        <button type="button" className="vi-btn is-clair vi-btn-rond" onClick={() => pivoter(-1)} aria-label="Tourner à gauche" title="Tourner à gauche"><RotateCcw size={19} /></button>
        <button type="button" className="vi-btn is-clair vi-btn-rond" onClick={() => pivoter(1)} aria-label="Tourner à droite" title="Tourner à droite"><RotateCw size={19} /></button>
        <button type="button" className="vi-btn is-clair" onClick={onReprendre}>Reprendre la photo</button>
        <button type="button" className="vi-btn" onClick={valider} disabled={travail}><Check size={18} /> {travail ? "Redressement…" : "Valider le recadrage"}</button>
      </div>
    </div>
  );
}
