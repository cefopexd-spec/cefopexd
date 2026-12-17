"use client";

/* =============================================
   MOTEUR DE LA CAMÉRA TÉLÉPHONE (CeFoPExD Visio)
   - image : caméra brute → (rotation, miroir, zoom numérique si besoin) → piste envoyée
   - son : micro choisi → gain (0 à 300 %) → piste envoyée, avec niveau mesuré
   Les pistes envoyées ne changent jamais : on remplace seulement leur source,
   ce qui évite toute coupure dans la salle.
   ============================================= */
export type Rotation = 0 | 90 | 180 | 270;
export type ReglagesImage = { rotation: Rotation; miroir: boolean; zoom: number; ips: number };

type Capacites = { zoom?: { min: number; max: number; step: number }; lampe: boolean };

export function capacites(piste: MediaStreamTrack | null): Capacites {
  const c = (piste?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean };
  return { zoom: c.zoom && c.zoom.max > c.zoom.min ? { min: c.zoom.min, max: c.zoom.max, step: c.zoom.step || 0.1 } : undefined, lampe: !!c.torch };
}

/* ---------- IMAGE ---------- */
export class TraitementImage {
  private toile = document.createElement("canvas");
  private ctx = this.toile.getContext("2d", { alpha: false })!;
  private lecteur = document.createElement("video");
  private sortie: MediaStreamTrack | null = null;
  private boucle = 0;
  private derniere = 0;
  private reglages: ReglagesImage = { rotation: 0, miroir: false, zoom: 1, ips: 30 };
  private zoomNatif = false;

  constructor() {
    this.lecteur.muted = true;
    this.lecteur.playsInline = true;
    this.lecteur.setAttribute("playsinline", "");
    // iPhone : la vidéo doit être dans la page pour être lue
    this.lecteur.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
    document.body.appendChild(this.lecteur);
  }

  /* Faut-il passer par le traitement (sinon la piste brute est envoyée telle quelle) */
  private necessaire() {
    const r = this.reglages;
    return r.rotation !== 0 || r.miroir || (!this.zoomNatif && r.zoom > 1.01);
  }

  private dessiner = (t: number) => {
    this.boucle = requestAnimationFrame(this.dessiner);
    if (t - this.derniere < 1000 / this.reglages.ips - 2) return;
    this.derniere = t;
    const v = this.lecteur;
    if (v.readyState < 2 || !v.videoWidth) return;
    const { rotation, miroir, zoom } = this.reglages;
    const couche = rotation === 90 || rotation === 270;
    const w = couche ? v.videoHeight : v.videoWidth, h = couche ? v.videoWidth : v.videoHeight;
    if (this.toile.width !== w || this.toile.height !== h) { this.toile.width = w; this.toile.height = h; }
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    if (miroir) ctx.scale(-1, 1);
    const z = this.zoomNatif ? 1 : Math.max(1, zoom);
    // Zoom numérique : recadrage au centre
    const sw = v.videoWidth / z, sh = v.videoHeight / z;
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, -v.videoWidth / 2, -v.videoHeight / 2, v.videoWidth, v.videoHeight);
    ctx.restore();
  };

  /* Renvoie la piste à envoyer pour cette source et ces réglages */
  appliquer(brute: MediaStreamTrack, reglages: ReglagesImage, zoomNatif: boolean): MediaStreamTrack {
    this.reglages = reglages;
    this.zoomNatif = zoomNatif;
    if (!this.necessaire()) { this.arreterBoucle(); return brute; }
    const flux = this.lecteur.srcObject as MediaStream | null;
    if (flux?.getVideoTracks()[0] !== brute) {
      this.lecteur.srcObject = new MediaStream([brute]);
      this.lecteur.play().catch(() => {});
    }
    if (!this.sortie || this.sortie.readyState === "ended") {
      this.sortie = this.toile.captureStream(60).getVideoTracks()[0];
    }
    if (!this.boucle) this.boucle = requestAnimationFrame(this.dessiner);
    return this.sortie;
  }

  private arreterBoucle() {
    if (this.boucle) cancelAnimationFrame(this.boucle);
    this.boucle = 0;
  }

  fermer() {
    this.arreterBoucle();
    this.sortie?.stop();
    this.sortie = null;
    this.lecteur.srcObject = null;
    this.lecteur.remove();
  }
}

/* ---------- SON ---------- */
export class TraitementSon {
  private ctx: AudioContext;
  private gain: GainNode;
  private analyse: AnalyserNode;
  private source: MediaStreamAudioSourceNode | null = null;
  private brute: MediaStreamTrack | null = null;
  private mesures = new Uint8Array(512);
  readonly sortie: MediaStreamTrack;

  constructor() {
    this.ctx = new AudioContext();
    this.gain = this.ctx.createGain();
    this.analyse = this.ctx.createAnalyser();
    this.analyse.fftSize = 512;
    const dest = this.ctx.createMediaStreamDestination();
    this.gain.connect(this.analyse);
    this.gain.connect(dest);
    this.sortie = dest.stream.getAudioTracks()[0];
  }

  async micro(opts: { appareil?: string; bruit: boolean }) {
    const flux = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(opts.appareil ? { deviceId: { exact: opts.appareil } } : {}),
        echoCancellation: opts.bruit, noiseSuppression: opts.bruit, autoGainControl: false,
        channelCount: 1, sampleRate: 48000,
      },
    });
    this.source?.disconnect();
    this.brute?.stop();
    this.brute = flux.getAudioTracks()[0];
    this.source = this.ctx.createMediaStreamSource(flux);
    this.source.connect(this.gain);
    await this.ctx.resume().catch(() => {});
  }

  volume(pourcent: number) {
    this.gain.gain.setTargetAtTime(Math.max(0, Math.min(3, pourcent / 100)), this.ctx.currentTime, 0.05);
  }

  /* Niveau de 0 à 1 */
  niveau() {
    this.analyse.getByteTimeDomainData(this.mesures);
    let s = 0;
    for (const v of this.mesures) { const x = (v - 128) / 128; s += x * x; }
    return Math.min(1, Math.sqrt(s / this.mesures.length) * 3);
  }

  reprendre() { return this.ctx.resume().catch(() => {}); }

  fermer() {
    this.source?.disconnect();
    this.brute?.stop();
    this.sortie.stop();
    this.ctx.close().catch(() => {});
  }
}
