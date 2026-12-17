"use client";

import { useRef } from "react";
import { ParticipantTile, useMaybeTrackRefContext, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Camera, Crown, Hand, MoreHorizontal, Pin, Presentation, Radio } from "lucide-react";
import { attr, estAnimateur, estCamera, estStudio, useSalle } from "./contexte";

/* =============================================
   VIGNETTE VIDÉO : clic droit (ou appui long) = menu du participant,
   double-clic = épingler en grand, badges (animateur, caméra, main levée, projecteur)
   ============================================= */
export default function Vignette({ trackRef, grand = false }: { trackRef?: TrackReferenceOrPlaceholder; grand?: boolean }) {
  const contexte = useMaybeTrackRefContext();
  const ref = trackRef ?? contexte;
  const c = useSalle();
  const appui = useRef<number | null>(null);
  if (!ref) return null;
  const p = ref.participant;
  const ecran = ref.source === Track.Source.ScreenShare;

  const ouvrir = (x: number, y: number) => c.ouvrirMenu(x, y, p);
  const debutAppui = (e: React.TouchEvent) => {
    const t = e.touches[0];
    appui.current = window.setTimeout(() => ouvrir(t.clientX, t.clientY), 550);
  };
  const finAppui = () => { if (appui.current) window.clearTimeout(appui.current); appui.current = null; };

  return (
    <div
      className={`lv-vignette ${grand ? "is-grand" : ""} ${c.epingle === p.identity ? "is-epingle" : ""}`}
      onContextMenu={(e) => { e.preventDefault(); ouvrir(e.clientX, e.clientY); }}
      onDoubleClick={() => c.epingler(c.epingle === p.identity ? null : p.identity)}
      onTouchStart={debutAppui} onTouchEnd={finAppui} onTouchMove={finAppui}
    >
      <ParticipantTile trackRef={ref} />
      <div className="lv-vignette-badges">
        {c.meta.projecteur === p.identity && <span className="is-projecteur"><Presentation size={12} /> Pour tous</span>}
        {c.epingle === p.identity && <span><Pin size={12} /> Épinglé</span>}
        {estAnimateur(p) && !ecran && <span className="is-anim"><Crown size={12} /> Animateur</span>}
        {estCamera(p) && <span className="is-cam"><Camera size={12} /> {p.name}</span>}
        {estStudio(p) && <span className="is-cam"><Radio size={12} /> Studio</span>}
        {ecran && <span>Écran de {p.name}</span>}
        {attr(p, "main") && <span className="is-main"><Hand size={12} /> Main levée</span>}
      </div>
      <button type="button" className="lv-vignette-plus" aria-label={`Actions pour ${p.name || "ce participant"}`}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); ouvrir(r.left, r.bottom + 4); }}>
        <MoreHorizontal size={16} />
      </button>
    </div>
  );
}
