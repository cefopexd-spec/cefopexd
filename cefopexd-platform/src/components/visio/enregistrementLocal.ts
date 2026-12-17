"use client";

import { Track, type Room } from "livekit-client";

/* =============================================
   ENREGISTREMENT DANS LA MÉMOIRE DE L'APPAREIL (sans serveur)
   Téléphone Android, iPhone, PC, iMac, MacBook : le site compose l'image de la salle
   (vidéos des participants, partage d'écran, noms) et mélange le son de tous,
   puis remet la vidéo à l'arrêt pour l'enregistrer sur l'appareil.
   ============================================= */
export type VideoPrete = { blob: Blob; nom: string; url: string };
export type EnregistreurLocal = { arreter: () => Promise<void> };

export const enregistrementLocalPossible = () =>
  typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;

function formatVideo() {
  const choix = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return choix.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/* Rectangle arrondi (repli pour les anciens navigateurs) */
function arrondi(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

type Tuile = { video: HTMLVideoElement | null; nom: string; ecran: boolean };

/* Les vignettes affichées dans la salle, partage d'écran en premier */
function lireTuiles(): Tuile[] {
  const tuiles = [...document.querySelectorAll<HTMLElement>(".vz-stage .lk-participant-tile")].map((el) => {
    const video = el.querySelector<HTMLVideoElement>("video");
    const actif = video && video.readyState >= 2 && video.videoWidth > 0 ? video : null;
    return {
      video: actif,
      nom: el.querySelector(".lk-participant-name")?.textContent?.trim() || "",
      ecran: el.getAttribute("data-lk-source") === "screen_share",
    };
  });
  return tuiles.sort((a, b) => Number(b.ecran) - Number(a.ecran));
}

function dessinerImage(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, x: number, y: number, w: number, h: number, couvrir: boolean) {
  const r = v.videoWidth / v.videoHeight;
  let dw = w, dh = w / r;
  if (couvrir ? dh < h : dh > h) { dh = h; dw = h * r; }
  ctx.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function dessinerTuile(ctx: CanvasRenderingContext2D, t: Tuile, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  arrondi(ctx, x, y, w, h, 14);
  ctx.clip();
  ctx.fillStyle = "#1B2140";
  ctx.fillRect(x, y, w, h);
  if (t.video) dessinerImage(ctx, t.video, x, y, w, h, !t.ecran);
  else {
    // Pas de caméra : initiales
    const ini = t.nom.split(/\s+/).map((m) => m[0]).join("").slice(0, 2).toUpperCase() || "•";
    const rayon = Math.min(w, h) * 0.18;
    ctx.fillStyle = "#2A40E8";
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, rayon, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 ${Math.round(rayon * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(ini, x + w / 2, y + h / 2);
  }
  if (t.nom) {
    ctx.font = "600 22px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const lw = Math.min(ctx.measureText(t.nom).width + 24, w - 20);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.beginPath(); arrondi(ctx, x + 10, y + h - 46, lw, 36, 9); ctx.fill();
    ctx.fillStyle = "#0F1535";
    ctx.fillText(t.nom, x + 22, y + h - 28, lw - 24);
  }
  ctx.restore();
}

function dessinerSalle(ctx: CanvasRenderingContext2D, W: number, H: number, titre: string, debut: number) {
  ctx.fillStyle = "#F4F6FA";
  ctx.fillRect(0, 0, W, H);
  // Bandeau du haut : titre, enregistrement, durée
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = "#050B47"; ctx.font = "700 26px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(`CeFoPExD Visio — ${titre}`, 24, 32, W - 260);
  const s = Math.floor((Date.now() - debut) / 1000);
  const duree = `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  ctx.fillStyle = "#D01B00"; ctx.beginPath(); ctx.arc(W - 170, 32, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#0F1535"; ctx.font = "600 22px system-ui, sans-serif"; ctx.fillText(duree, W - 152, 32);

  const tuiles = lireTuiles();
  const zx = 16, zy = 80, zw = W - 32, zh = H - 96, g = 12;
  if (!tuiles.length) return;
  if (tuiles[0].ecran) {
    // Partage d'écran en grand, les autres à droite
    const autres = tuiles.slice(1, 6);
    const lw = autres.length ? Math.round(zw * 0.22) : 0;
    dessinerTuile(ctx, tuiles[0], zx, zy, zw - (lw ? lw + g : 0), zh);
    const th = autres.length ? Math.min((zh - g * (autres.length - 1)) / autres.length, lw * 0.5625) : 0;
    autres.forEach((t, i) => dessinerTuile(ctx, t, zx + zw - lw, zy + i * (th + g), lw, th));
    return;
  }
  const liste = tuiles.slice(0, 16);
  const n = liste.length;
  const cols = Math.ceil(Math.sqrt(n * (zw / zh) / (16 / 9)));
  const c = Math.max(1, Math.min(n, cols));
  const lignes = Math.ceil(n / c);
  const tw = (zw - g * (c - 1)) / c, th = (zh - g * (lignes - 1)) / lignes;
  liste.forEach((t, i) => {
    const l = Math.floor(i / c), k = i % c;
    const restants = l === lignes - 1 ? n - l * c : c;
    const decal = ((c - restants) * (tw + g)) / 2;
    dessinerTuile(ctx, t, zx + decal + k * (tw + g), zy + l * (th + g), tw, th);
  });
}

export function demarrerEnregistrementLocal(opts: { room: Room; titre: string; surFin: (v: VideoPrete | null, erreur?: string) => void }): EnregistreurLocal {
  const petit = window.innerWidth < 700;
  const W = petit ? 1280 : 1920, H = petit ? 720 : 1080;
  const toile = document.createElement("canvas");
  toile.width = W; toile.height = H;
  const ctx = toile.getContext("2d")!;
  const debut = Date.now();
  dessinerSalle(ctx, W, H, opts.titre, debut);
  // Minuterie (et non requestAnimationFrame) : l'image continue même si l'onglet passe en arrière-plan
  const image = window.setInterval(() => dessinerSalle(ctx, W, H, opts.titre, debut), 1000 / 25);

  // Son : tous les participants + mon micro, mis à jour quand quelqu'un arrive
  const audio = new AudioContext();
  audio.resume().catch(() => {});
  const sortieSon = audio.createMediaStreamDestination();
  const branches = new Map<string, MediaStreamAudioSourceNode>();
  const brancherSons = () => {
    const pistes: MediaStreamTrack[] = [];
    const micro = opts.room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
    if (micro) pistes.push(micro);
    opts.room.remoteParticipants.forEach((p) => p.audioTrackPublications.forEach((pub) => { if (pub.track?.mediaStreamTrack) pistes.push(pub.track.mediaStreamTrack); }));
    for (const piste of pistes) {
      if (branches.has(piste.id) || piste.readyState !== "live") continue;
      const src = audio.createMediaStreamSource(new MediaStream([piste]));
      src.connect(sortieSon);
      branches.set(piste.id, src);
    }
  };
  brancherSons();
  const sons = window.setInterval(brancherSons, 2000);

  const flux = new MediaStream([...toile.captureStream(25).getVideoTracks(), ...sortieSon.stream.getAudioTracks()]);
  const type = formatVideo();
  const enreg = new MediaRecorder(flux, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: petit ? 1_800_000 : 3_000_000, audioBitsPerSecond: 128_000 });
  const morceaux: Blob[] = [];
  enreg.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
  let finie: () => void = () => {};
  const termine = new Promise<void>((ok) => { finie = ok; });
  enreg.onstop = () => {
    window.setTimeout(() => finie(), 0);
    window.clearInterval(image);
    window.clearInterval(sons);
    flux.getTracks().forEach((t) => t.stop());
    audio.close().catch(() => {});
    if (!morceaux.length) return opts.surFin(null, "Aucune image enregistrée.");
    const blob = new Blob(morceaux, { type: enreg.mimeType || type || "video/webm" });
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const jour = new Date().toLocaleString("sv-SE", { timeZone: "Africa/Lome" }).slice(0, 16).replace(/[: ]/g, "-");
    const titre = opts.titre.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "reunion";
    opts.surFin({ blob, nom: `CeFoPExD-Visio-${titre}-${jour}.${ext}`, url: URL.createObjectURL(blob) });
  };
  enreg.start(1000);
  return { arreter: () => { if (enreg.state !== "inactive") enreg.stop(); else finie(); return termine; } };
}

/* Remet la vidéo à l'appareil : téléchargement (PC, Mac, Android) ou « Enregistrer la vidéo » (iPhone, iPad) */
export function telechargerVideo(v: VideoPrete) {
  const a = document.createElement("a");
  a.href = v.url; a.download = v.nom;
  document.body.appendChild(a); a.click(); a.remove();
}
export async function partagerVideo(v: VideoPrete) {
  const fichier = new File([v.blob], v.nom, { type: v.blob.type });
  if (navigator.canShare?.({ files: [fichier] })) {
    await navigator.share({ files: [fichier], title: v.nom }).catch(() => {});
    return true;
  }
  return false;
}
