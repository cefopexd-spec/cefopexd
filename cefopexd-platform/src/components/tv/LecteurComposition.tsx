"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { Scene } from "@/lib/tv";
import { HAUTEUR, LARGEUR, chargerMedias, dessiner, dureeTotale, synchroniserVideos, type Habillage, type Medias } from "./moteur";
import { Musique } from "./musique";

/* Lecteur d'une composition (vidéo produite à partir de textes, d'images et de vidéos),
   avec son habillage (modèle, thème, contacts, texte défilant) et sa musique */
/* Commandes extérieures (barre de la TV) */
export type PiloteComposition = { basculer: () => void; relancer: () => void; deplacer: (s: number) => void; temps: () => number; duree: number };

export default function LecteurComposition({
  scenes, habillage = {}, auto = true, boucle = false, onFin, controles = true, muet = false, vitesse = 1, piloteRef, onLecture,
}: {
  scenes: Scene[]; habillage?: Habillage; auto?: boolean; boucle?: boolean; onFin?: () => void; controles?: boolean; muet?: boolean;
  vitesse?: number; piloteRef?: React.RefObject<PiloteComposition | null>; onLecture?: (enLecture: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const medias = useRef<Medias | null>(null);
  const temps = useRef(0);
  const finRef = useRef(onFin);
  const habRef = useRef(habillage);
  const audio = useRef<AudioContext | null>(null);
  const musique = useRef<Musique | null>(null);
  const [lecture, setLecture] = useState(auto);
  const [pret, setPret] = useState(false);
  const [tour, setTour] = useState(0); // chaque relecture relance la musique
  const total = dureeTotale(scenes);
  const vitesseRef = useRef(vitesse);
  useEffect(() => { vitesseRef.current = vitesse; }, [vitesse]);
  useEffect(() => { onLecture?.(lecture); }, [lecture, onLecture]);

  useEffect(() => { finRef.current = onFin; }, [onFin]);
  useEffect(() => { habRef.current = habillage; }, [habillage]);

  // Chargement des images et vidéos des scènes
  useEffect(() => {
    let actif = true;
    medias.current = null;
    temps.current = 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPret(false);
    chargerMedias(scenes, muet).then((m) => {
      if (!actif) return;
      medias.current = m;
      setPret(true);
    });
    return () => {
      actif = false;
      if (medias.current) synchroniserVideos(medias.current, -1, false);
    };
  }, [scenes, muet]);

  // Musique : démarre avec la lecture, suit la pause et la reprise
  const cleMusique = JSON.stringify(habillage.musique ?? null);
  useEffect(() => {
    const m = habRef.current.musique;
    if (!pret || muet || !m || m.type === "aucune") return;
    const ctx = new AudioContext();
    audio.current = ctx;
    const mu = new Musique(ctx, ctx.destination, m, Math.max(1, total - temps.current));
    musique.current = mu;
    void ctx.resume().catch(() => {});
    void mu.demarrer();
    // Le navigateur n'autorise le son qu'après un premier geste : on relance au premier clic ou appui
    const reveil = () => { if (ctx.state === "suspended") void ctx.resume().catch(() => {}); };
    document.addEventListener("pointerdown", reveil);
    document.addEventListener("keydown", reveil);
    return () => {
      document.removeEventListener("pointerdown", reveil);
      document.removeEventListener("keydown", reveil);
      mu.arreter();
      musique.current = null;
      audio.current = null;
      window.setTimeout(() => void ctx.close().catch(() => {}), 500);
    };
  }, [pret, muet, total, tour, cleMusique]);

  useEffect(() => {
    const ctx = audio.current;
    if (!ctx) return;
    if (lecture) { void ctx.resume().catch(() => {}); musique.current?.reprendre(); }
    else { void ctx.suspend().catch(() => {}); musique.current?.pause(); }
  }, [lecture, tour]);

  // Boucle d'animation
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    const m = medias.current;
    if (!ctx || !m || !pret) return;
    let raf = 0;
    let avant = performance.now();
    const image = (maintenant: number) => {
      const dt = (maintenant - avant) / 1000;
      avant = maintenant;
      if (lecture) temps.current += dt * vitesseRef.current;
      if (temps.current >= total) {
        if (boucle) { temps.current = 0; setTour((x) => x + 1); }
        else {
          temps.current = total;
          dessiner(ctx, scenes, m, total - 0.01, total, habRef.current);
          synchroniserVideos(m, -1, false);
          setLecture(false);
          finRef.current?.();
          return;
        }
      }
      const i = dessiner(ctx, scenes, m, temps.current, total, habRef.current);
      synchroniserVideos(m, i, lecture);
      raf = requestAnimationFrame(image);
    };
    raf = requestAnimationFrame(image);
    return () => cancelAnimationFrame(raf);
  }, [pret, lecture, scenes, total, boucle]);

  const relancer = () => { temps.current = 0; setTour((x) => x + 1); setLecture(true); };
  useEffect(() => {
    if (!piloteRef) return;
    piloteRef.current = {
      basculer: () => (temps.current >= total ? relancer() : setLecture((l) => !l)),
      relancer,
      deplacer: (s) => { temps.current = Math.min(Math.max(0, temps.current + s), Math.max(0, total - 0.05)); },
      temps: () => temps.current,
      duree: total,
    };
    return () => { piloteRef.current = null; };
  });

  return (
    <div className="tv-compo">
      <canvas ref={canvas} width={LARGEUR} height={HAUTEUR} aria-label="Vidéo CeFoPExD TV" />
      {!pret && <div className="tv-compo-charge">Chargement…</div>}
      {controles && pret && (
        <div className="tv-compo-ctrl">
          <button type="button" onClick={() => (temps.current >= total ? relancer() : setLecture((l) => !l))} aria-label={lecture ? "Pause" : "Lecture"}>
            {lecture ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button type="button" onClick={relancer} aria-label="Recommencer"><RotateCcw size={16} /></button>
        </div>
      )}
    </div>
  );
}
