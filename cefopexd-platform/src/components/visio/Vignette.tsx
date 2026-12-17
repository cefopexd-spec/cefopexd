"use client";

import { useRef } from "react";
import type React from "react";
import { ParticipantTile, useIsMuted, useMaybeTrackRefContext, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import {
  Camera, Crown, Hand, Maximize2, MessageSquare, Mic, MicOff, MonitorOff, MonitorUp, MoreHorizontal, Pin, PinOff, Presentation, Radio, Video, VideoOff,
} from "lucide-react";

/* Plein écran de la vignette (ordinateur, Android) ; sur iPhone, plein écran de la vidéo */
function agrandir(el: HTMLElement | null) {
  if (!el) return;
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  if (el.requestFullscreen) { el.requestFullscreen().catch(() => {}); return; }
  const v = el.querySelector("video") as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
  v?.webkitEnterFullscreen?.();
}
import { attr, estAnimateur, estCamera, estStudio, useSalle } from "./contexte";

/* =============================================
   VIGNETTE VIDÉO : clic droit (ou appui long) = menu du participant,
   double-clic = épingler en grand, badges (animateur, caméra, main levée, projecteur)
   ============================================= */
/* =============================================
   ACTIONS RAPIDES au survol (ou au toucher) de la vignette d'un participant
   Animateur : couper / demander d'ouvrir le micro et la caméra, inviter à partager ou arrêter l'écran,
   afficher en grand pour tous ; tout le monde : message privé, épingler pour soi
   ============================================= */
function ActionsRapides({ p }: { p: Participant }) {
  const c = useSalle();
  const micCoupe = useIsMuted({ participant: p, source: Track.Source.Microphone, publication: p.getTrackPublication(Track.Source.Microphone) });
  const camCoupee = useIsMuted({ participant: p, source: Track.Source.Camera, publication: p.getTrackPublication(Track.Source.Camera) });
  const partageEcran = !!p.getTrackPublication(Track.Source.ScreenShare);
  const ecranAutorise = attr(p, "ecran") === "1" || estAnimateur(p);
  const moi = p.identity === c.moi;
  const nom = p.name || "ce participant";
  const demander = async (quoi: "micro" | "camera") => {
    if (await c.envoyer({ t: "demande", quoi }, [p.identity])) c.notifier(`Demande envoyée à ${nom}.`);
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  if (moi || estCamera(p) || estStudio(p)) return null;
  return (
    <div className="lv-actions-rapides" onClick={stop} onDoubleClick={stop} onContextMenu={stop}>
      {c.animateur && (
        <>
          <button type="button" className={micCoupe ? "is-coupe" : ""} onClick={() => (micCoupe ? demander("micro") : c.moderer("couper_micro", p.identity))}
            title={micCoupe ? `Demander à ${nom} d'ouvrir son micro` : `Couper le micro de ${nom}`}>
            {micCoupe ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          <button type="button" className={camCoupee ? "is-coupe" : ""} onClick={() => (camCoupee ? demander("camera") : c.moderer("couper_camera", p.identity))}
            title={camCoupee ? `Demander à ${nom} d'ouvrir sa caméra` : `Couper la caméra de ${nom}`}>
            {camCoupee ? <VideoOff size={16} /> : <Video size={16} />}
          </button>
          <button type="button" className={partageEcran ? "is-actif" : ""}
            onClick={() => (partageEcran ? c.moderer("arreter_ecran", p.identity) : ecranAutorise ? c.moderer("retirer_ecran", p.identity) : c.moderer("autoriser_ecran", p.identity))}
            title={partageEcran ? `Arrêter le partage de ${nom}` : ecranAutorise ? `Retirer à ${nom} l'autorisation de partager` : `Inviter ${nom} à partager son écran`}>
            {partageEcran || ecranAutorise ? <MonitorOff size={16} /> : <MonitorUp size={16} />}
          </button>
          <button type="button" className={c.meta.projecteur === p.identity ? "is-actif" : ""}
            onClick={() => c.moderer("projecteur", c.meta.projecteur === p.identity ? undefined : p.identity)}
            title={c.meta.projecteur === p.identity ? "Ne plus afficher en grand pour tous" : `Afficher ${nom} en grand pour tous`}>
            <Presentation size={16} />
          </button>
        </>
      )}
      <button type="button" onClick={() => c.ecrirePrive(p)} title={`Message privé à ${nom}`}><MessageSquare size={16} /></button>
      <button type="button" onClick={() => c.epingler(c.epingle === p.identity ? null : p.identity)} title={c.epingle === p.identity ? "Désépingler" : "Épingler en grand (pour moi)"}>
        {c.epingle === p.identity ? <PinOff size={16} /> : <Pin size={16} />}
      </button>
    </div>
  );
}

export default function Vignette({ trackRef, grand = false }: { trackRef?: TrackReferenceOrPlaceholder; grand?: boolean }) {
  const contexte = useMaybeTrackRefContext();
  const ref = trackRef ?? contexte;
  const c = useSalle();
  const appui = useRef<number | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  if (!ref) return null;
  const p = ref.participant;
  const ecran = ref.source === Track.Source.ScreenShare;
  const presentation = ecran && ref.publication?.trackName === "presentation";

  const ouvrir = (x: number, y: number) => c.ouvrirMenu(x, y, p);
  const debutAppui = (e: React.TouchEvent) => {
    const t = e.touches[0];
    appui.current = window.setTimeout(() => ouvrir(t.clientX, t.clientY), 550);
  };
  const finAppui = () => { if (appui.current) window.clearTimeout(appui.current); appui.current = null; };

  return (
    <div
      ref={cadre}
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
        {ecran && <span className="is-projecteur">{presentation ? <><Presentation size={12} /> Présenté par {p.name}</> : <>Écran de {p.name}</>}</span>}
        {attr(p, "main") && <span className="is-main"><Hand size={12} /> Main levée</span>}
      </div>
      {(ecran || grand) && (
        <button type="button" className="lv-vignette-grand" onClick={() => agrandir(cadre.current)} aria-label="Afficher en plein écran" title="Plein écran">
          <Maximize2 size={16} />
        </button>
      )}
      {!ecran && <ActionsRapides p={p} />}
      <button type="button" className="lv-vignette-plus" aria-label={`Actions pour ${p.name || "ce participant"}`}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); ouvrir(r.left, r.bottom + 4); }}>
        <MoreHorizontal size={16} />
      </button>
    </div>
  );
}
