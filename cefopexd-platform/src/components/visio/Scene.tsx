"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CarouselLayout, ConnectionStateToast, FocusLayout, FocusLayoutContainer, GridLayout, LayoutContextProvider,
  ParticipantTile, RoomAudioRenderer, StartAudio, TrackToggle, useChat, useDataChannel, useIsRecording,
  useLocalParticipant, useLocalParticipantPermissions, useParticipants, useRoomContext, useSpeakingParticipants, useTracks,
} from "@livekit/components-react";
import { RoomEvent, Track, type Participant } from "livekit-client";
import {
  Circle, Hand, LayoutGrid, LogOut, MessageSquare, MicOff, MoreVertical, PhoneOff, Presentation, Smile, Square, Users, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import PanneauParticipants from "./PanneauParticipants";
import PanneauChat from "./PanneauChat";
import type { InfosSalle } from "./Salle";

const REACTIONS = ["👍", "👏", "❤️", "😂", "🎉", "😮", "🙏", "✅"];
type Bulle = { id: number; emoji: string; nom: string; x: number };
export type Toast = { id: number; texte: string };

export const attr = (p: Participant | undefined, k: string) => p?.attributes?.[k] ?? "";

/* =============================================
   SCÈNE DE LA SALLE : vidéos, partage d'écran, barre de commandes,
   discussion, participants, réactions, mains levées, modération
   ============================================= */
export default function Scene({ infos, role, chatActif }: { infos: InfosSalle; role: string; chatActif: boolean }) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const permissions = useLocalParticipantPermissions();
  const participants = useParticipants();
  const enregistrement = useIsRecording();
  const parlants = useSpeakingParticipants();
  const [panneau, setPanneau] = useState<"chat" | "participants" | null>(null);
  const [vue, setVue] = useState<"galerie" | "intervenant">("galerie");
  const [menuReac, setMenuReac] = useState(false);
  const [menuPlus, setMenuPlus] = useState(false);
  const [bulles, setBulles] = useState<Bulle[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lus, setLus] = useState(0);
  const [debut] = useState(() => Date.now());
  const [ecoule, setEcoule] = useState(0);

  const moi = localParticipant;
  const animateur = attr(moi, "role") === "animateur" || role === "animateur";
  const enAttente = attr(moi, "attente") === "1";
  const mainLevee = !!attr(moi, "main");
  const peutPublier = permissions?.canPublish ?? true;
  const sources = permissions?.canPublishSources ?? [];
  const peutPartager = infos.mode === "appel" || animateur || sources.length === 0 || sources.includes(3 as never);
  const session = infos.mode === "session";

  const notifier = useCallback((texte: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, texte }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  /* Modération (animateurs) */
  const moderer = useCallback(async (action: string, identite?: string) => {
    const res = await fetch("/api/livekit/moderation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: infos.id, action, identite }),
    });
    const r = (await res.json().catch(() => ({}))) as { erreur?: string };
    if (!res.ok) notifier(r.erreur ?? "Action impossible.");
    return res.ok;
  }, [infos.id, notifier]);

  /* Chronomètre */
  useEffect(() => {
    const t = window.setInterval(() => setEcoule(Math.floor((Date.now() - debut) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [debut]);

  /* Événements : parole reçue, mains levées, arrivées en salle d'attente */
  const precedents = useRef<Record<string, Record<string, string>>>({});
  useEffect(() => {
    const surAttributs = (changes: Record<string, string>, p: Participant) => {
      const avant = precedents.current[p.identity] ?? {};
      precedents.current[p.identity] = { ...p.attributes };
      if (p.identity === moi.identity) {
        if (changes.attente === "0" && avant.attente === "1") notifier("L'animateur vous a admis(e) dans la salle.");
        if (changes.parole === "1" && avant.parole !== "1") notifier("Vous avez la parole : activez votre micro.");
        if (changes.parole === "0" && avant.parole === "1") notifier("La parole vous a été retirée.");
        if (changes.role === "animateur" && avant.role !== "animateur") notifier("Vous êtes désormais co-animateur.");
        if ("main" in changes && !changes.main && avant.main) notifier("Votre main a été baissée.");
      } else if (animateur) {
        if (changes.main && !avant.main) notifier(`✋ ${p.name || "Un participant"} lève la main`);
      }
    };
    const surArrivee = (p: Participant) => {
      precedents.current[p.identity] = { ...p.attributes };
      if (animateur && attr(p, "attente") === "1") notifier(`${p.name || "Quelqu'un"} attend en salle d'attente`);
    };
    room.on(RoomEvent.ParticipantAttributesChanged, surAttributs);
    room.on(RoomEvent.ParticipantConnected, surArrivee);
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, surAttributs);
      room.off(RoomEvent.ParticipantConnected, surArrivee);
    };
  }, [room, moi.identity, animateur, notifier]);

  /* Réactions */
  const ajouterBulle = (emoji: string, nom: string) => {
    const id = Date.now() + Math.random();
    setBulles((b) => [...b.slice(-20), { id, emoji, nom, x: 10 + Math.random() * 70 }]);
    window.setTimeout(() => setBulles((b) => b.filter((x) => x.id !== id)), 3500);
  };
  const { send: envoyerReaction } = useDataChannel("reactions", (msg) => {
    try {
      const { emoji } = JSON.parse(new TextDecoder().decode(msg.payload)) as { emoji: string };
      if (REACTIONS.includes(emoji)) ajouterBulle(emoji, msg.from?.name ?? "");
    } catch { /* ignoré */ }
  });
  const reagir = async (emoji: string) => {
    setMenuReac(false);
    ajouterBulle(emoji, "Vous");
    await envoyerReaction(new TextEncoder().encode(JSON.stringify({ emoji })), { reliable: false, topic: "reactions" }).catch(() => {});
  };

  /* Discussion */
  const chat = useChat();
  const nonLus = panneau === "chat" ? 0 : Math.max(0, chat.chatMessages.length - lus);
  const [vuJusqua, setVuJusqua] = useState(-1);
  if (panneau === "chat" && vuJusqua !== chat.chatMessages.length) {
    setVuJusqua(chat.chatMessages.length);
    setLus(chat.chatMessages.length);
  }

  /* Vidéos */
  const tracks = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }],
    { updateOnlyOn: [RoomEvent.ActiveSpeakersChanged], onlySubscribed: false },
  );
  const visibles = tracks.filter((t) => attr(t.participant, "attente") !== "1" || t.participant.identity === moi.identity);
  const partage = visibles.find((t) => t.source === Track.Source.ScreenShare);
  const cameras = visibles.filter((t) => t.source === Track.Source.Camera);
  const orateur = cameras.find((t) => t.participant.identity === parlants[0]?.identity) ?? cameras.find((t) => attr(t.participant, "role") === "animateur") ?? cameras[0];
  const focus = partage ?? (vue === "intervenant" ? orateur : undefined);

  const attente = participants.filter((p) => attr(p, "attente") === "1");
  const mains = participants.filter((p) => attr(p, "main")).sort((a, b) => Number(attr(a, "main")) - Number(attr(b, "main")));

  const leverMain = async () => {
    await moi.setAttributes({ main: mainLevee ? "" : String(Date.now()) }).catch(() => notifier("Impossible de lever la main."));
  };
  const basculerEnregistrement = async () => {
    const res = await fetch("/api/livekit/enregistrement", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: infos.id, action: enregistrement ? "arreter" : "demarrer" }),
    });
    const r = (await res.json().catch(() => ({}))) as { erreur?: string };
    notifier(res.ok ? (enregistrement ? "Enregistrement arrêté : le replay sera disponible sur la page du cours." : "Enregistrement démarré.") : r.erreur ?? "Enregistrement impossible.");
  };
  const terminerPourTous = async () => {
    if (!window.confirm("Terminer la session pour tous les participants ?")) return;
    if (await moderer("terminer")) room.disconnect();
  };
  const quitter = async () => {
    if (infos.mode === "appel") {
      const autres = participants.filter((p) => p.identity !== moi.identity).length;
      if (autres === 0) await createClient().from("appels").update({ statut: "termine" }).eq("id", infos.id);
    }
    room.disconnect();
  };

  const duree = `${Math.floor(ecoule / 3600) ? `${Math.floor(ecoule / 3600)}:` : ""}${String(Math.floor((ecoule % 3600) / 60)).padStart(2, "0")}:${String(ecoule % 60).padStart(2, "0")}`;

  /* ---------- Salle d'attente ---------- */
  if (enAttente) {
    return (
      <div className="vz-attente">
        <RoomAudioRenderer />
        <div className="vz-attente-box">
          <span className="vz-pulse" />
          <h2>Salle d&#39;attente</h2>
          <p>L&#39;animateur va vous admettre dans « {infos.titre} ». Restez sur cette page.</p>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={() => room.disconnect()}><LogOut size={15} /> Quitter</button>
        </div>
        {toasts.map((t) => <div key={t.id} className="vz-toast">{t.texte}</div>)}
      </div>
    );
  }

  return (
    <LayoutContextProvider>
      <div className={`vz-scene ${panneau ? "has-panel" : ""}`}>
        <header className="vz-top">
          <div className="vz-top-title">
            <strong>{infos.titre}</strong>
            <span>{duree} · <Users size={13} /> {participants.length}</span>
          </div>
          <div className="vz-top-badges">
            {enregistrement && <span className="vz-rec"><Circle size={10} fill="currentColor" /> Enregistrement</span>}
            {animateur && session && <span className="vz-host">Animateur</span>}
            {session && !partage && (
              <button type="button" className="vz-chip" onClick={() => setVue((v) => (v === "galerie" ? "intervenant" : "galerie"))}>
                {vue === "galerie" ? <><Presentation size={14} /> Vue intervenant</> : <><LayoutGrid size={14} /> Vue galerie</>}
              </button>
            )}
          </div>
        </header>

        <div className="vz-stage">
          {focus ? (
            <FocusLayoutContainer className="vz-focus">
              <CarouselLayout tracks={cameras.filter((c) => c !== focus)}><ParticipantTile /></CarouselLayout>
              <FocusLayout trackRef={focus} />
            </FocusLayoutContainer>
          ) : (
            <GridLayout tracks={cameras}><ParticipantTile /></GridLayout>
          )}
          <div className="vz-bulles" aria-hidden>
            {bulles.map((b) => <span key={b.id} style={{ left: `${b.x}%` }}>{b.emoji}<small>{b.nom}</small></span>)}
          </div>
          <div className="vz-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className="vz-toast">{t.texte}</div>)}</div>
          {session && !peutPublier && !animateur && (
            <div className="vz-floor-note"><Hand size={14} /> Mode conférence : levez la main pour demander la parole.</div>
          )}
        </div>

        {panneau && (
          <aside className="vz-panel">
            <header>
              <strong>{panneau === "chat" ? "Discussion" : `Participants (${participants.length})`}</strong>
              <button type="button" onClick={() => setPanneau(null)} aria-label="Fermer"><X size={18} /></button>
            </header>
            {panneau === "chat"
              ? <PanneauChat chat={chat} actif={chatActif} moi={moi.identity} />
              : <PanneauParticipants participants={participants} moi={moi.identity} animateur={animateur && session} attente={attente} mains={mains} moderer={moderer} />}
          </aside>
        )}

        <footer className="vz-bar">
          <div className="vz-bar-group">
            <TrackToggle source={Track.Source.Microphone} showIcon disabled={!peutPublier} className="vz-btn">{""}</TrackToggle>
            <TrackToggle source={Track.Source.Camera} showIcon disabled={!peutPublier} className="vz-btn">{""}</TrackToggle>
            {peutPartager && peutPublier && (
              <TrackToggle source={Track.Source.ScreenShare} showIcon captureOptions={{ audio: true, selfBrowserSurface: "include" }} className="vz-btn vz-hide-sm">{""}</TrackToggle>
            )}
          </div>
          <div className="vz-bar-group">
            {session && (
              <button type="button" className={`vz-btn ${mainLevee ? "is-on" : ""}`} onClick={leverMain} title="Lever la main">
                <Hand size={20} /><span>{mainLevee ? "Baisser" : "Main"}</span>
              </button>
            )}
            <div className="vz-pop">
              <button type="button" className="vz-btn" onClick={() => setMenuReac((m) => !m)} title="Réactions"><Smile size={20} /><span>Réagir</span></button>
              {menuReac && <div className="vz-pop-menu vz-reac">{REACTIONS.map((e) => <button key={e} type="button" onClick={() => reagir(e)}>{e}</button>)}</div>}
            </div>
            <button type="button" className={`vz-btn ${panneau === "chat" ? "is-on" : ""}`} onClick={() => setPanneau((p) => (p === "chat" ? null : "chat"))} title="Discussion">
              <MessageSquare size={20} /><span>Chat</span>{nonLus > 0 && <i className="vz-dot">{nonLus}</i>}
            </button>
            <button type="button" className={`vz-btn ${panneau === "participants" ? "is-on" : ""}`} onClick={() => setPanneau((p) => (p === "participants" ? null : "participants"))} title="Participants">
              <Users size={20} /><span>{participants.length}</span>
              {animateur && attente.length + mains.length > 0 && <i className="vz-dot">{attente.length + mains.length}</i>}
            </button>
            {animateur && session && (
              <div className="vz-pop">
                <button type="button" className="vz-btn" onClick={() => setMenuPlus((m) => !m)} title="Animation"><MoreVertical size={20} /><span>Plus</span></button>
                {menuPlus && (
                  <div className="vz-pop-menu vz-plus" onClick={() => setMenuPlus(false)}>
                    <button type="button" onClick={basculerEnregistrement}>{enregistrement ? <><Square size={15} /> Arrêter l&#39;enregistrement</> : <><Circle size={15} /> Enregistrer (replay)</>}</button>
                    <button type="button" onClick={() => moderer("couper_tous")}><MicOff size={15} /> Couper tous les micros</button>
                    <button type="button" onClick={() => moderer("baisser_toutes")}><Hand size={15} /> Baisser toutes les mains</button>
                    {attente.length > 0 && <button type="button" onClick={() => moderer("admettre_tous")}><Users size={15} /> Admettre la salle d&#39;attente ({attente.length})</button>}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="vz-bar-group">
            <button type="button" className="vz-btn is-leave" onClick={quitter}><LogOut size={20} /><span>Quitter</span></button>
            {animateur && session && <button type="button" className="vz-btn is-end" onClick={terminerPourTous}><PhoneOff size={20} /><span>Terminer</span></button>}
          </div>
        </footer>
        <RoomAudioRenderer />
        <StartAudio label="Cliquez pour activer le son" className="vz-start-audio" />
        <ConnectionStateToast />
      </div>
    </LayoutContextProvider>
  );
}

