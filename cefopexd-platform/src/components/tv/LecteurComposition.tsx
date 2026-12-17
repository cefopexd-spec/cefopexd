"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { Scene } from "@/lib/tv";
import { HAUTEUR, LARGEUR, chargerMedias, dessiner, dureeTotale, synchroniserVideos, type Medias } from "./moteur";

/* Lecteur d'une composition (vidéo produite à partir de textes, d'images et de vidéos) */
export default function LecteurComposition({
  scenes, auto = true, boucle = false, onFin, controles = true, muet = false,
}: { scenes: Scene[]; auto?: boolean; boucle?: boolean; onFin?: () => void; controles?: boolean; muet?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const medias = useRef<Medias | null>(null);
  const temps = useRef(0);
  const finRef = useRef(onFin);
  const [lecture, setLecture] = useState(auto);
  const [pret, setPret] = useState(false);
  const total = dureeTotale(scenes);

  useEffect(() => { finRef.current = onFin; }, [onFin]);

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
      if (lecture) temps.current += dt;
      if (temps.current >= total) {
        if (boucle) temps.current = 0;
        else {
          temps.current = total;
          dessiner(ctx, scenes, m, total - 0.01, total);
          synchroniserVideos(m, -1, false);
          setLecture(false);
          finRef.current?.();
          return;
        }
      }
      const i = dessiner(ctx, scenes, m, temps.current, total);
      synchroniserVideos(m, i, lecture);
      raf = requestAnimationFrame(image);
    };
    raf = requestAnimationFrame(image);
    return () => cancelAnimationFrame(raf);
  }, [pret, lecture, scenes, total, boucle]);

  const relancer = () => { temps.current = 0; setLecture(true); };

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
