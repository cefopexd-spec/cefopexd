"use client";

import type { MusiqueVideo, StyleMusique } from "@/lib/tv";

/* =============================================
   MUSIQUE DES VIDÉOS CEFOPEXD TV
   « Automatique » : une musique de publicité composée en direct dans le navigateur
   (accords, basse, arpèges, percussions), sans droits d'auteur à payer.
   « Fichier » : un son importé (MP3, WAV, M4A…), joué en boucle.
   La musique fond à l'entrée et à la sortie de la vidéo.
   ============================================= */
type Reglage = { bpm: number; accords: number[][]; basse: "croches" | "noires" | "longue"; arpege: boolean; batterie: "pub" | "afro" | "douce" | "aucune"; pad: number };

// Accords (notes MIDI) : progressions simples et lumineuses
const DO = [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]];        // Do – Sol – Lam – Fa
const LA_MIN = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];    // Lam – Fa – Do – Sol
const RE = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]];        // Ré – Sim – Sol – La

const STYLES: Record<StyleMusique, Reglage> = {
  dynamique: { bpm: 118, accords: DO, basse: "croches", arpege: true, batterie: "pub", pad: 0.05 },
  inspirant: { bpm: 92, accords: RE, basse: "noires", arpege: true, batterie: "douce", pad: 0.07 },
  calme: { bpm: 72, accords: LA_MIN, basse: "longue", arpege: false, batterie: "aucune", pad: 0.09 },
  festif: { bpm: 108, accords: DO, basse: "croches", arpege: false, batterie: "afro", pad: 0.045 },
};

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class Musique {
  private ctx: AudioContext;
  private sortie: AudioNode;
  private maitre: GainNode;
  private bruit: AudioBuffer;
  private minuterie = 0;
  private prochain = 0;
  private temps = 0;            // nombre de doubles-croches déjà programmées
  private debut = 0;
  private fin = 0;
  private reglage: Reglage | null = null;
  private element: HTMLAudioElement | null = null;
  private source: MediaElementAudioSourceNode | null = null;

  constructor(ctx: AudioContext, sortie: AudioNode, private musique: MusiqueVideo, private duree: number) {
    this.ctx = ctx;
    this.sortie = sortie;
    this.maitre = ctx.createGain();
    this.maitre.gain.value = 0;
    this.maitre.connect(sortie);
    this.bruit = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.bruit.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /* Démarre la musique (attend le chargement d'un fichier importé) */
  async demarrer() {
    const m = this.musique;
    if (m.type === "aucune") return;
    const volume = Math.max(0, Math.min(100, m.volume)) / 100;
    const t = this.ctx.currentTime + 0.05;
    this.debut = t;
    this.fin = t + this.duree;
    const g = this.maitre.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(volume, t + 0.8);
    g.setValueAtTime(volume, Math.max(t + 0.8, this.fin - 1.8));
    g.linearRampToValueAtTime(0, this.fin);

    if (m.type === "fichier") {
      const a = new Audio();
      a.crossOrigin = "anonymous";
      a.loop = true;
      a.preload = "auto";
      a.src = m.url;
      this.element = a;
      this.source = this.ctx.createMediaElementSource(a);
      this.source.connect(this.maitre);
      await a.play().catch(() => {});
      return;
    }
    this.reglage = STYLES[m.style] ?? STYLES.dynamique;
    this.prochain = t;
    this.temps = 0;
    this.programmer();
    this.minuterie = window.setInterval(() => this.programmer(), 120);
  }

  pause() { this.element?.pause(); }
  reprendre() { if (this.element) void this.element.play().catch(() => {}); }

  arreter() {
    window.clearInterval(this.minuterie);
    this.minuterie = 0;
    try { this.maitre.gain.cancelScheduledValues(this.ctx.currentTime); this.maitre.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); } catch { /* contexte fermé */ }
    if (this.element) { this.element.pause(); this.element.src = ""; }
    window.setTimeout(() => { try { this.maitre.disconnect(); this.source?.disconnect(); } catch { /* déjà débranché */ } }, 400);
  }

  /* Programme les notes des 0,4 prochaines secondes (horloge audio : suit pause et reprise) */
  private programmer() {
    const r = this.reglage;
    if (!r) return;
    const pas = 60 / r.bpm / 4; // une double-croche
    while (this.prochain < this.ctx.currentTime + 0.4 && this.prochain < this.fin) {
      this.note16(this.temps, this.prochain, pas, r);
      this.temps++;
      this.prochain += pas;
    }
    if (this.prochain >= this.fin) window.clearInterval(this.minuterie);
  }

  private note16(n: number, t: number, pas: number, r: Reglage) {
    const mesure = Math.floor(n / 16);
    const dans = n % 16;
    const accord = r.accords[mesure % r.accords.length];
    // Nappe d'accords à chaque mesure
    if (dans === 0) for (const note of accord) this.voix(freq(note), t, pas * 16, "triangle", r.pad, 0.25, 1400);
    // Basse
    const fond = freq(accord[0] - 24);
    if (r.basse === "croches" && dans % 2 === 0) this.voix(fond, t, pas * 1.6, "sawtooth", 0.07, 0.01, 520);
    if (r.basse === "noires" && dans % 4 === 0) this.voix(fond, t, pas * 3.5, "triangle", 0.11, 0.01, 700);
    if (r.basse === "longue" && dans === 0) this.voix(fond, t, pas * 15, "sine", 0.12, 0.3, 400);
    // Arpège lumineux
    if (r.arpege && dans % 2 === 0) {
      const motif = [0, 1, 2, 1, 0, 2, 1, 2];
      this.voix(freq(accord[motif[(dans / 2) % 8]] + 12), t, pas * 1.4, "square", 0.022, 0.005, 2600);
    }
    // Percussions
    if (r.batterie === "pub") {
      if (dans % 4 === 0) this.grosseCaisse(t, 0.55);
      if (dans === 4 || dans === 12) this.claque(t, 0.18);
      if (dans % 2 === 1) this.charleston(t, 0.05);
    } else if (r.batterie === "afro") {
      if (dans === 0 || dans === 6 || dans === 10) this.grosseCaisse(t, 0.5);
      if ([3, 7, 11, 14].includes(dans)) this.tambour(t, dans % 2 ? 196 : 262, 0.16);
      this.charleston(t, dans % 4 === 2 ? 0.07 : 0.03);
      if (dans === 8) this.claque(t, 0.12);
    } else if (r.batterie === "douce") {
      if (dans === 0 || dans === 8) this.grosseCaisse(t, 0.3);
      if (dans % 4 === 2) this.charleston(t, 0.035);
    }
  }

  private voix(f: number, t: number, d: number, type: OscillatorType, vol: number, attaque: number, coupure: number) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const filtre = this.ctx.createBiquadFilter();
    o.type = type; o.frequency.value = f;
    filtre.type = "lowpass"; filtre.frequency.value = coupure;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.max(0.005, attaque));
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(filtre).connect(g).connect(this.maitre);
    o.start(t); o.stop(t + d + 0.05);
  }

  private grosseCaisse(t: number, vol: number) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g).connect(this.maitre);
    o.start(t); o.stop(t + 0.35);
  }

  private souffle(t: number, vol: number, d: number, type: BiquadFilterType, f: number) {
    const s = this.ctx.createBufferSource();
    const filtre = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    s.buffer = this.bruit;
    filtre.type = type; filtre.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(filtre).connect(g).connect(this.maitre);
    s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }
  private charleston(t: number, vol: number) { this.souffle(t, vol, 0.05, "highpass", 7000); }
  private claque(t: number, vol: number) { this.souffle(t, vol, 0.16, "bandpass", 1500); }

  private tambour(t: number, f: number, vol: number) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f * 1.4, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.maitre);
    o.start(t); o.stop(t + 0.25);
  }
}
