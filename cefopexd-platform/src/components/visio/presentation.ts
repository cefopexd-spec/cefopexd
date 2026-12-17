"use client";

import { LocalVideoTrack, RoomEvent, Track, type LocalTrackPublication, type Room } from "livekit-client";

/* =============================================
   PRÉSENTER À TOUS : image, PDF (page par page) ou texte
   Le contenu est dessiné sur une image 1920 × 1080 et diffusé comme un partage d'écran :
   il s'affiche en grand chez tous les participants, depuis un ordinateur comme depuis un téléphone.
   ============================================= */
export type Contenu =
  | { genre: "image"; nom: string; image: CanvasImageSource; l: number; h: number }
  | { genre: "pdf"; nom: string; pages: number; page: number; rendre: (page: number) => Promise<HTMLCanvasElement> }
  | { genre: "texte"; nom: string; texte: string };

export type EtatPresentation = { nom: string; genre: Contenu["genre"]; page?: number; pages?: number };

const W = 1920, H = 1080;
export const FORMATS_PRESENTABLES = "image/*,application/pdf,.pdf,.txt,text/plain";

export const presentationPossible = () =>
  typeof window !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;

/* Ouvre un fichier de l'appareil ou de la session */
export async function lireFichier(fichier: Blob, nom: string): Promise<Contenu> {
  const type = fichier.type || "";
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|heic|avif)$/i.test(nom)) {
    const url = URL.createObjectURL(fichier);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return { genre: "image", nom, image: img, l: img.naturalWidth, h: img.naturalHeight };
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("Cette image ne peut pas être lue (format non pris en charge par ce navigateur).");
    }
  }
  if (type === "application/pdf" || /\.pdf$/i.test(nom)) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
    const cache = new Map<number, HTMLCanvasElement>();
    const rendre = async (n: number) => {
      const deja = cache.get(n);
      if (deja) return deja;
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const echelle = Math.min(W / base.width, H / base.height) * 1.5;
      const vue = page.getViewport({ scale: echelle });
      const toile = document.createElement("canvas");
      toile.width = Math.ceil(vue.width); toile.height = Math.ceil(vue.height);
      await page.render({ canvas: toile, canvasContext: toile.getContext("2d")!, viewport: vue }).promise;
      if (cache.size > 6) cache.delete(cache.keys().next().value!);
      cache.set(n, toile);
      return toile;
    };
    return { genre: "pdf", nom, pages: doc.numPages, page: 1, rendre };
  }
  if (type.startsWith("text/") || /\.txt$/i.test(nom)) {
    return { genre: "texte", nom, texte: (await fichier.text()).slice(0, 4000) };
  }
  throw new Error("Présentez une image, un PDF ou un texte. Pour un Word ou un PowerPoint : enregistrez-le en PDF, ou partagez votre écran.");
}

function lignes(ctx: CanvasRenderingContext2D, texte: string, largeur: number) {
  const res: string[] = [];
  for (const para of texte.split(/\n/)) {
    if (!para.trim()) { res.push(""); continue; }
    let ligne = "";
    for (const mot of para.split(/\s+/)) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      if (ctx.measureText(essai).width > largeur && ligne) { res.push(ligne); ligne = mot; }
      else ligne = essai;
    }
    res.push(ligne);
  }
  return res;
}

export class Presentateur {
  private toile = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private piste: LocalVideoTrack | null = null;
  private minuterie = 0;
  private image: HTMLCanvasElement | CanvasImageSource | null = null;
  contenu: Contenu | null = null;

  constructor(private room: Room, private auteur: string, private surChange: (e: EtatPresentation | null) => void) {
    this.toile.width = W; this.toile.height = H;
    this.ctx = this.toile.getContext("2d")!;
    room.on(RoomEvent.LocalTrackUnpublished, this.surRetrait);
  }

  // Partage arrêté autrement (bouton Écran, autorisation retirée par l'animateur)
  private surRetrait = (pub: LocalTrackPublication) => {
    if (this.piste && pub.track === this.piste) { this.piste = null; void this.arreter(); }
  };

  detacher() { this.room.off(RoomEvent.LocalTrackUnpublished, this.surRetrait); }

  private dessiner() {
    const ctx = this.ctx, c = this.contenu;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);
    if (!c) return;
    if (c.genre === "texte") {
      ctx.fillStyle = "#0B22D6"; ctx.fillRect(0, 0, W, 10);
      ctx.fillStyle = "#050B47";
      let taille = 64;
      let ls: string[] = [];
      // La police s'adapte à la longueur du texte
      for (; taille >= 26; taille -= 4) {
        ctx.font = `600 ${taille}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ls = lignes(ctx, c.texte, W - 240);
        if (ls.length * taille * 1.35 <= H - 260) break;
      }
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      const hauteur = ls.length * taille * 1.35;
      let y = Math.max(110, (H - hauteur) / 2);
      for (const l of ls) { ctx.fillText(l, 120, y, W - 240); y += taille * 1.35; }
    } else if (this.image) {
      const iw = c.genre === "image" ? c.l : (this.image as HTMLCanvasElement).width;
      const ih = c.genre === "image" ? c.h : (this.image as HTMLCanvasElement).height;
      const r = Math.min(W / iw, (H - 60) / ih);
      const dw = iw * r, dh = ih * r;
      ctx.drawImage(this.image, (W - dw) / 2, (H - 60 - dh) / 2, dw, dh);
    }
    // Pied : titre, auteur, page
    ctx.fillStyle = "#F4F6FA"; ctx.fillRect(0, H - 60, W, 60);
    ctx.fillStyle = "#4A5175"; ctx.font = "500 24px system-ui, sans-serif"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.fillText(`CeFoPExD Visio · ${c.nom} · présenté par ${this.auteur}`, 28, H - 30, W - 300);
    if (c.genre === "pdf") { ctx.textAlign = "right"; ctx.fillText(`Page ${c.page} / ${c.pages}`, W - 28, H - 30); }
  }

  private etat(): EtatPresentation | null {
    const c = this.contenu;
    return c ? { nom: c.nom, genre: c.genre, ...(c.genre === "pdf" ? { page: c.page, pages: c.pages } : {}) } : null;
  }

  async presenter(contenu: Contenu) {
    this.contenu = contenu;
    this.image = contenu.genre === "image" ? contenu.image : contenu.genre === "pdf" ? await contenu.rendre(contenu.page) : null;
    this.dessiner();
    if (!this.piste) {
      // Un seul partage à la fois : l'écran partagé s'arrête
      await this.room.localParticipant.setScreenShareEnabled(false).catch(() => {});
      const flux = this.toile.captureStream(10);
      this.piste = new LocalVideoTrack(flux.getVideoTracks()[0], undefined, false);
      await this.room.localParticipant.publishTrack(this.piste, {
        source: Track.Source.ScreenShare, name: "presentation", simulcast: false,
        videoEncoding: { maxBitrate: 2_500_000, maxFramerate: 10 },
      });
      // L'image est redessinée régulièrement pour les participants qui arrivent en cours
      this.minuterie = window.setInterval(() => this.dessiner(), 400);
    }
    this.surChange(this.etat());
  }

  async page(sens: 1 | -1) {
    const c = this.contenu;
    if (c?.genre !== "pdf") return;
    const n = Math.min(c.pages, Math.max(1, c.page + sens));
    if (n === c.page) return;
    c.page = n;
    this.image = await c.rendre(n);
    this.dessiner();
    this.surChange(this.etat());
  }

  async arreter() {
    window.clearInterval(this.minuterie);
    if (this.piste) {
      await this.room.localParticipant.unpublishTrack(this.piste, true).catch(() => {});
      this.piste = null;
    }
    if (this.contenu?.genre === "image" && this.contenu.image instanceof HTMLImageElement) URL.revokeObjectURL(this.contenu.image.src);
    this.contenu = null;
    this.image = null;
    this.surChange(null);
  }

  get actif() { return !!this.piste; }
}
