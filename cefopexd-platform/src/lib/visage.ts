"use client";

/* =============================================
   DÉTECTION DU VISAGE (MediaPipe, sur le téléphone)
   - guide la personne en direct (rapprochez-vous, centrez, lumière…)
   - calcule un cadrage « photo d'identité » : tête ≈ 72 % de la hauteur, format 3:4
   ============================================= */
const VERSION = "1.5.0";
type Detecteur = { detectForVideo: (s: HTMLVideoElement | HTMLImageElement, t: number) => { detections: { boundingBox?: { originX: number; originY: number; width: number; height: number } }[] } };
let detecteur: Promise<Detecteur | null> | null = null;

export function chargerDetecteur() {
  if (!detecteur) {
    detecteur = (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fichiers = await FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`);
        return (await FaceDetector.createFromOptions(fichiers, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite", delegate: "GPU" },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.55,
        })) as unknown as Detecteur;
      } catch {
        return null; // le cadrage reste possible à la main
      }
    })();
  }
  return detecteur;
}

export type Boite = { x: number; y: number; w: number; h: number }; // en pixels de l'image
let dernierTemps = 0;

export async function detecterVisages(source: HTMLVideoElement | HTMLImageElement): Promise<Boite[] | null> {
  const d = await chargerDetecteur();
  if (!d) return null;
  dernierTemps = Math.max(dernierTemps + 1, performance.now());
  try {
    return d.detectForVideo(source, dernierTemps).detections
      .map((x) => x.boundingBox)
      .filter((b): b is NonNullable<typeof b> => !!b)
      .map((b) => ({ x: b.originX, y: b.originY, w: b.width, h: b.height }));
  } catch { return null; }
}

/* Conseil donné en direct à partir du visage détecté */
export function conseilVisage(boites: Boite[] | null, vw: number, vh: number, lumiere: number): { ok: boolean; texte: string } {
  if (boites === null) return { ok: false, texte: "Placez votre visage dans l'ovale" };
  if (boites.length === 0) return { ok: false, texte: "Aucun visage : placez-vous face à la caméra" };
  if (boites.length > 1) return { ok: false, texte: "Une seule personne dans le cadre" };
  const b = boites[0];
  const taille = b.h / vh;
  const cx = (b.x + b.w / 2) / vw, cy = (b.y + b.h / 2) / vh;
  if (lumiere < 60) return { ok: false, texte: "Trop sombre : mettez-vous face à la lumière" };
  if (taille < 0.22) return { ok: false, texte: "Rapprochez-vous un peu" };
  if (taille > 0.62) return { ok: false, texte: "Reculez un peu" };
  if (Math.abs(cx - 0.5) > 0.13 || Math.abs(cy - 0.47) > 0.15) return { ok: false, texte: "Centrez votre visage dans l'ovale" };
  if (lumiere > 235) return { ok: false, texte: "Trop de lumière : évitez le contre-jour" };
  return { ok: true, texte: "Parfait, ne bougez plus" };
}

/* Luminosité moyenne (0-255) de la zone du visage */
export function luminosite(source: CanvasImageSource, b: Boite | undefined, vw: number, vh: number) {
  const c = document.createElement("canvas");
  c.width = 24; c.height = 24;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const z = b ?? { x: vw * 0.3, y: vh * 0.25, w: vw * 0.4, h: vh * 0.5 };
  ctx.drawImage(source, z.x, z.y, z.w, z.h, 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  let t = 0;
  for (let i = 0; i < d.length; i += 4) t += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return t / (d.length / 4);
}

/* Cadrage portrait 3:4 autour du visage, en fractions de l'image (4 coins) */
export function cadragePortrait(b: Boite | undefined, iw: number, ih: number) {
  let H: number, cx: number, cy: number;
  if (b) {
    H = b.h * 2.05;                 // la tête (front → menton ≈ 1,35 × boîte) occupe ~70 % de la hauteur
    cx = b.x + b.w / 2;
    cy = b.y + b.h / 2 - b.h * 0.08;
  } else {
    H = ih * 0.86; cx = iw / 2; cy = ih / 2;
  }
  let W = H * 0.75;
  if (H > ih) { H = ih; W = H * 0.75; }
  if (W > iw) { W = iw; H = W / 0.75; }
  const x = Math.min(Math.max(0, cx - W / 2), iw - W);
  const y = Math.min(Math.max(0, cy - H / 2), ih - H);
  return [
    { x: x / iw, y: y / ih }, { x: (x + W) / iw, y: y / ih },
    { x: (x + W) / iw, y: (y + H) / ih }, { x: x / iw, y: (y + H) / ih },
  ];
}
