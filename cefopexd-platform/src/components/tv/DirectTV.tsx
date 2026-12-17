"use client";

import { useEffect, useMemo, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useRoomInfo, useTracks, type TrackReference } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Loader2, Radio, Volume2 } from "lucide-react";
import type { DirectTV as Direct } from "@/lib/tv";

/* =============================================
   CEFOPEXD TV : regarder un événement public en direct (spectateur invisible)
   Priorité d'affichage : personne mise en avant par l'animateur, partage d'écran, caméra de l'animateur.
   ============================================= */
function ImageDirect() {
  const pistes = useTracks([Track.Source.ScreenShare, Track.Source.Camera], { onlySubscribed: true });
  const { metadata } = useRoomInfo();
  const projecteur = useMemo(() => {
    try { return (JSON.parse(metadata || "{}") as { projecteur?: string }).projecteur ?? null; } catch { return null; }
  }, [metadata]);
  const role = (t: TrackReference) => t.participant.attributes?.role ?? "";
  const choix =
    pistes.find((t) => projecteur && t.participant.identity === projecteur && t.source === Track.Source.ScreenShare)
    ?? pistes.find((t) => projecteur && t.participant.identity === projecteur)
    ?? pistes.find((t) => t.source === Track.Source.ScreenShare)
    ?? pistes.find((t) => role(t) === "animateur")
    ?? pistes.find((t) => t.participant.isSpeaking)
    ?? pistes[0];
  const vignettes = pistes.filter((t) => t !== choix && t.source === Track.Source.Camera).slice(0, 4);
  if (!choix) return <div className="tv-direct-attente"><Radio size={30} /><p>Le direct va commencer…</p></div>;
  return (
    <div className="tv-direct-image">
      <VideoTrack trackRef={choix} className="tv-direct-principal" />
      {vignettes.length > 0 && (
        <div className="tv-direct-vignettes">
          {vignettes.map((t) => <VideoTrack key={t.publication?.trackSid ?? t.participant.identity} trackRef={t} />)}
        </div>
      )}
      <span className="tv-direct-nom">{choix.participant.name || "CeFoPExD"}</span>
    </div>
  );
}

export default function DirectTV({ direct }: { direct: Direct }) {
  const [acces, setAcces] = useState<{ jeton: string; url: string } | null>(null);
  const [message, setMessage] = useState("");
  const [son, setSon] = useState(false);

  useEffect(() => {
    let actif = true;
    let minuteur = 0;
    const demander = async () => {
      const r = await fetch("/api/livekit/tv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: direct.id }) });
      const j = (await r.json().catch(() => ({}))) as { jeton?: string; url?: string; erreur?: string; attente?: boolean };
      if (!actif) return;
      if (j.jeton && j.url) setAcces({ jeton: j.jeton, url: j.url });
      else {
        setMessage(j.erreur ?? "Direct indisponible.");
        if (j.attente) minuteur = window.setTimeout(demander, 20000);
      }
    };
    demander();
    return () => { actif = false; window.clearTimeout(minuteur); };
  }, [direct.id]);

  if (!acces) {
    return (
      <div className="tv-direct-attente">
        {message ? <Radio size={30} /> : <Loader2 size={30} className="spin" />}
        <strong>{direct.titre}</strong>
        <p>{message || "Connexion au direct…"}</p>
      </div>
    );
  }
  return (
    <LiveKitRoom serverUrl={acces.url} token={acces.jeton} connect audio={false} video={false} className="tv-direct" onDisconnected={() => { setAcces(null); setMessage("Le direct est terminé ou la connexion a été coupée. Rechargez la page pour revenir."); }}>
      <ImageDirect />
      {son ? <RoomAudioRenderer /> : (
        <button type="button" className="tv-son" onClick={() => setSon(true)}><Volume2 size={18} /> Activer le son</button>
      )}
    </LiveKitRoom>
  );
}
