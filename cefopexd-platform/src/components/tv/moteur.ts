"use client";

import type { Scene } from "@/lib/tv";

/* =============================================
   MOTEUR DE COMPOSITION CEFOPEXD TV
   Dessine une vidéo à partir de scènes (image ou vidéo, titre, texte, couleur) sur un canevas 16:9.
   Sert à la lecture en direct sur la TV et à l'export d'un fichier vidéo (MediaRecorder).
   ============================================= */
export const LARGEUR = 1280;
export const HAUTEUR = 720;

export type Medias = { images: (HTMLImageElement | null)[]; videos: (HTMLVideoElement | null)[]; logo: HTMLImageElement | null };

const memeOrigine = (url: string) => url.startsWith("/") || (typeof window !== "undefined" && url.startsWith(window.location.origin));

export function chargerImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    if (!memeOrigine(url)) img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = url;
  });
}

export function chargerVideo(url: string, muet: boolean): Promise<HTMLVideoElement | null> {
  return new Promise((ok) => {
    const v = document.createElement("video");
    if (!memeOrigine(url)) v.crossOrigin = "anonymous";
    v.preload = "auto";
    v.playsInline = true;
    v.muted = muet;
    v.loop = true;
    v.onloadeddata = () => ok(v);
    v.onerror = () => ok(null);
    v.src = url;
    v.load();
  });
}

export async function chargerMedias(scenes: Scene[], muet = false): Promise<Medias> {
  const [images, videos, logo] = await Promise.all([
    Promise.all(scenes.map((s) => (s.image ? chargerImage(s.image) : Promise.resolve(null)))),
    Promise.all(scenes.map((s) => (s.video ? chargerVideo(s.video, muet) : Promise.resolve(null)))),
    chargerImage("/logo-cefopexd.png"),
  ]);
  return { images, videos, logo };
}

/* Position dans la composition : scène courante et temps écoulé dans la scène */
export function positionA(scenes: Scene[], t: number) {
  let debut = 0;
  for (let i = 0; i < scenes.length; i++) {
    const d = Math.max(1, Number(scenes[i].duree) || 5);
    if (t < debut + d) return { index: i, local: t - debut, duree: d };
    debut += d;
  }
  const last = scenes.length - 1;
  return { index: Math.max(0, last), local: Math.max(1, Number(scenes[last]?.duree) || 5), duree: Math.max(1, Number(scenes[last]?.duree) || 5) };
}
export const dureeTotale = (scenes: Scene[]) => scenes.reduce((s, x) => s + Math.max(1, Number(x.duree) || 5), 0);

function couvrir(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, echelle: number, decalX: number) {
  if (!sw || !sh) return;
  const r = Math.max(LARGEUR / sw, HAUTEUR / sh) * echelle;
  const w = sw * r;
  const h = sh * r;
  ctx.drawImage(src, (LARGEUR - w) / 2 + decalX, (HAUTEUR - h) / 2, w, h);
}

function lignes(ctx: CanvasRenderingContext2D, texte: string, largeurMax: number) {
  const mots = texte.split(/\s+/);
  const res: string[] = [];
  let ligne = "";
  for (const m of mots) {
    const essai = ligne ? `${ligne} ${m}` : m;
    if (ctx.measureText(essai).width > largeurMax && ligne) { res.push(ligne); ligne = m; } else ligne = essai;
  }
  if (ligne) res.push(ligne);
  return res;
}

const adoucir = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/* Dessine l'image t (secondes) de la composition */
export function dessiner(ctx: CanvasRenderingContext2D, scenes: Scene[], medias: Medias, t: number, total = dureeTotale(scenes)) {
  const { index, local, duree } = positionA(scenes, t);
  const s = scenes[index];
  const couleur = s?.couleur || "#0B22D6";
  const p = local / duree;
  ctx.save();
  ctx.fillStyle = "#050B47";
  ctx.fillRect(0, 0, LARGEUR, HAUTEUR);

  // Fond : vidéo ou image, avec mouvement
  const anim = s?.animation ?? "zoom";
  const echelle = anim === "zoom" ? 1 + 0.12 * p : anim === "glisse" ? 1.1 : 1.03;
  const decal = anim === "glisse" ? -50 + 100 * p : 0;
  const video = medias.videos[index];
  const image = medias.images[index];
  if (video && video.readyState >= 2) couvrir(ctx, video, video.videoWidth, video.videoHeight, 1, 0);
  else if (image) couvrir(ctx, image, image.naturalWidth, image.naturalHeight, echelle, decal);
  else {
    const g = ctx.createLinearGradient(0, 0, LARGEUR, HAUTEUR);
    g.addColorStop(0, couleur);
    g.addColorStop(1, "#050B47");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
  }

  // Voile pour la lisibilité du texte
  const voile = ctx.createLinearGradient(0, 0, LARGEUR * 0.75, 0);
  voile.addColorStop(0, "rgba(5, 11, 71, 0.88)");
  voile.addColorStop(0.65, "rgba(5, 11, 71, 0.45)");
  voile.addColorStop(1, "rgba(5, 11, 71, 0)");
  ctx.fillStyle = voile;
  ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
  const bas = ctx.createLinearGradient(0, HAUTEUR * 0.55, 0, HAUTEUR);
  bas.addColorStop(0, "rgba(5, 11, 71, 0)");
  bas.addColorStop(1, "rgba(5, 11, 71, 0.75)");
  ctx.fillStyle = bas;
  ctx.fillRect(0, HAUTEUR * 0.55, LARGEUR, HAUTEUR * 0.45);

  // Titre et texte : entrée en glissant, sortie en fondu
  const entree = adoucir(local / 0.8);
  const sortie = local > duree - 0.45 ? Math.max(0, (duree - local) / 0.45) : 1;
  ctx.globalAlpha = entree * sortie;
  const x = 90 - (1 - entree) * 40;
  ctx.font = "800 58px 'Plus Jakarta Sans', system-ui, sans-serif";
  const lt = lignes(ctx, s?.titre ?? "", 780).slice(0, 3);
  ctx.font = "500 28px Inter, system-ui, sans-serif";
  const lx = s?.texte ? lignes(ctx, s.texte, 760).slice(0, 5) : [];
  const hauteurBloc = lt.length * 66 + (lx.length ? 24 + lx.length * 40 : 0);
  let y = Math.max(150, (HAUTEUR - hauteurBloc) / 2 + 20);
  ctx.fillStyle = couleur;
  ctx.fillRect(x - 28, y - 50, 8, hauteurBloc + 10);
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 12;
  ctx.font = "800 58px 'Plus Jakarta Sans', system-ui, sans-serif";
  for (const l of lt) { ctx.fillText(l, x, y); y += 66; }
  if (lx.length) {
    y += 12;
    ctx.font = "500 28px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    for (const l of lx) { ctx.fillText(l, x, y); y += 40; }
  }
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;

  // Logo du centre et signature de la chaîne
  if (medias.logo) {
    const lw = 190;
    const lh = (medias.logo.naturalHeight / medias.logo.naturalWidth) * lw;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.beginPath();
    ctx.roundRect(LARGEUR - lw - 56, 34, lw + 24, lh + 20, 12);
    ctx.fill();
    ctx.drawImage(medias.logo, LARGEUR - lw - 44, 44, lw, lh);
  }
  ctx.font = "800 18px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText("CeFoPExD TV", 56, 62);
  ctx.fillStyle = "#F82303";
  ctx.beginPath();
  ctx.arc(44, 56, 6, 0, Math.PI * 2);
  ctx.fill();

  // Barre de progression aux couleurs du logo
  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  ctx.fillRect(0, HAUTEUR - 6, LARGEUR, 6);
  ctx.fillStyle = couleur;
  ctx.fillRect(0, HAUTEUR - 6, LARGEUR * Math.min(1, t / Math.max(1, total)), 6);

  // Fondu d'entrée de chaque scène
  if (local < 0.35) {
    ctx.fillStyle = `rgba(5, 11, 71, ${1 - local / 0.35})`;
    ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
  }
  ctx.restore();
  return index;
}

/* Gère la lecture des vidéos de scène : seule la vidéo de la scène courante joue */
export function synchroniserVideos(medias: Medias, index: number, enLecture: boolean) {
  medias.videos.forEach((v, i) => {
    if (!v) return;
    if (i === index && enLecture) { if (v.paused) v.play().catch(() => {}); }
    else if (!v.paused) v.pause();
  });
}

/* Export : rejoue la composition en temps réel et l'enregistre en fichier vidéo */
export function formatExport() {
  const formats = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return formats.find((f) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(f)) ?? "";
}

export async function exporterComposition(scenes: Scene[], onProgres: (p: number) => void): Promise<Blob> {
  if (typeof MediaRecorder === "undefined") throw new Error("Votre navigateur ne sait pas enregistrer de vidéo. Utilisez Chrome, Edge ou Firefox récent.");
  const medias = await chargerMedias(scenes, false);
  const canvas = document.createElement("canvas");
  canvas.width = LARGEUR;
  canvas.height = HAUTEUR;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canevas indisponible.");
  // Vérifie que les médias peuvent être enregistrés (images d'un autre site sans autorisation)
  dessiner(ctx, scenes, medias, 0.5);
  try { ctx.getImageData(0, 0, 1, 1); } catch { throw new Error("Une image ou une vidéo provient d'un site qui interdit son enregistrement. Importez-la dans la médiathèque du centre."); }

  const flux = canvas.captureStream(30);
  let audio: AudioContext | null = null;
  if (medias.videos.some(Boolean)) {
    audio = new AudioContext();
    const sortie = audio.createMediaStreamDestination();
    medias.videos.forEach((v) => { if (v) audio!.createMediaElementSource(v).connect(sortie); });
    sortie.stream.getAudioTracks().forEach((t) => flux.addTrack(t));
  }
  const type = formatExport();
  const rec = new MediaRecorder(flux, { mimeType: type || undefined, videoBitsPerSecond: 5_000_000 });
  const morceaux: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && morceaux.push(e.data);
  const fini = new Promise<Blob>((ok) => { rec.onstop = () => ok(new Blob(morceaux, { type: rec.mimeType || type || "video/webm" })); });

  const total = dureeTotale(scenes);
  rec.start(500);
  const depart = performance.now();
  await new Promise<void>((ok) => {
    const image = () => {
      const t = (performance.now() - depart) / 1000;
      if (t >= total) { ok(); return; }
      const i = dessiner(ctx, scenes, medias, t, total);
      synchroniserVideos(medias, i, true);
      onProgres(Math.round((t / total) * 100));
      requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
  });
  synchroniserVideos(medias, -1, false);
  rec.stop();
  flux.getTracks().forEach((t) => t.stop());
  await audio?.close().catch(() => {});
  onProgres(100);
  return fini;
}
