"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CarouselLayout, GridLayout, useConnectionState, LayoutContextProvider, RoomAudioRenderer, StartAudio, TrackToggle,
  useDataChannel, useIsRecording, useLocalParticipant, useLocalParticipantPermissions, useParticipants, useRoomContext,
  useRoomInfo, useSpeakingParticipants, useTracks,
} from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, type Participant } from "livekit-client";

/* État de la connexion, en français */
function EtatConnexion() {
  const etat = useConnectionState();
  const texte = etat === ConnectionState.Connecting ? "Connexion à la salle…"
    : etat === ConnectionState.Reconnecting || etat === ConnectionState.SignalReconnecting ? "Connexion instable : reconnexion en cours…"
    : etat === ConnectionState.Disconnected ? "Déconnecté de la salle" : "";
  return texte ? <div className="lk-toast lk-toast-connection-state" role="status">{texte}</div> : null;
}
import {
  Camera, Circle, Copy, FileText, Hand, Hourglass, Info, LayoutGrid, LogOut, Maximize, Megaphone, MessageSquare, MessageSquareOff,
  Mic, MicOff, MonitorUp, MoreVertical, PhoneOff, Presentation, Settings, ShieldCheck, Smile, Square, Users, VideoOff, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import PanneauParticipants from "./PanneauParticipants";
import PanneauChat from "./PanneauChat";
import PanneauDocuments from "./PanneauDocuments";
import PanneauCameras from "./PanneauCameras";
import PanneauParametres, { type Affichage } from "./PanneauParametres";
import MenuParticipant from "./MenuParticipant";
import Vignette from "./Vignette";
import {
  Contexte, attr, estAnimateur, estCamera, estStudio, type CtxSalle, type Message, type MetaSalle, type Paquet,
} from "./contexte";
import type { InfosSalle } from "./Salle";

export { attr } from "./contexte";
const REACTIONS = ["👍", "👏", "❤️", "😂", "🎉", "😮", "🙏", "✅"];
type Bulle = { id: number; emoji: string; nom: string; x: number };
export type Toast = { id: number; texte: string };
type Panneau = "chat" | "participants" | "documents" | "cameras" | "parametres" | "infos";
const AFFICHAGE_DEFAUT: Affichage = { disposition: "galerie", bande: "bas", taille: "moyenne", sansVideo: false, miroir: true };
const CLE_AFFICHAGE = "cefolive-affichage";

/* =============================================
   CeFoPExD Live — SCÈNE DE LA SALLE
   Vidéos (galerie, intervenant, vignettes en haut / bas / gauche / droite, miniatures ou grandes),
   épingler, afficher en grand pour tous, partage d'écran, caméras supplémentaires, studio,
   discussion publique et privée, documents, mains levées, réactions, demandes,
   modération complète par clic droit sur chaque participant.
   ============================================= */
export default function Scene({ infos, role, chatActif, options }: {
  infos: InfosSalle; role: string; chatActif: boolean;
  options?: { attente: boolean; parole: boolean; ecranTous?: boolean };
}) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const permissions = useLocalParticipantPermissions();
  const participants = useParticipants();
  const enregistrement = useIsRecording();
  const parlants = useSpeakingParticipants();
  const { metadata } = useRoomInfo();

  const [panneau, setPanneau] = useState<Panneau | null>(null);
  const [affichage, setAffichageEtat] = useState<Affichage>(AFFICHAGE_DEFAUT);
  const [epingle, setEpingle] = useState<string | null>(null);
  const [menuReac, setMenuReac] = useState(false);
  const [menuPlus, setMenuPlus] = useState(false);
  const [menuCtx, setMenuCtx] = useState<{ x: number; y: number; p: Participant } | null>(null);
  const [bulles, setBulles] = useState<Bulle[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [lus, setLus] = useState(0);
  const [destinataire, setDestinataire] = useState("tous");
  const [annonce, setAnnonce] = useState("");
  const [demande, setDemande] = useState<"micro" | "camera" | null>(null);
  const [versionDocs, setVersionDocs] = useState(0);
  const [debut] = useState(() => Date.now());
  const [ecoule, setEcoule] = useState(0);

  const moi = localParticipant;
  const animateur = attr(moi, "role") === "animateur" || role === "animateur";
  const session = infos.mode === "session";
  const enAttente = attr(moi, "attente") === "1";
  const mainLevee = !!attr(moi, "main");
  const peutPublier = permissions?.canPublish ?? true;
  const sources = permissions?.canPublishSources ?? [];
  const peutPartager = infos.mode === "appel" || animateur || sources.length === 0 || sources.includes(3 as never);
  const jaiDemande = attr(moi, "demande") === "ecran";

  /* État de la salle diffusé par le serveur */
  const meta: MetaSalle = useMemo(() => {
    const base: MetaSalle = { mode: options?.parole === false ? "conference" : "reunion", chat: chatActif, attente: options?.attente, ecranTous: options?.ecranTous };
    try { return { ...base, ...JSON.parse(metadata || "{}") }; } catch { return base; }
  }, [metadata, chatActif, options?.parole, options?.attente, options?.ecranTous]);
  const discussionOuverte = infos.mode === "appel" || animateur || meta.chat !== false;

  /* Préférences d'affichage conservées sur l'appareil */
  useEffect(() => {
    try {
      const a = JSON.parse(localStorage.getItem(CLE_AFFICHAGE) || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (a) setAffichageEtat({ ...AFFICHAGE_DEFAUT, ...a });
    } catch { /* ignoré */ }
  }, []);
  const setAffichage = (a: Affichage) => {
    setAffichageEtat(a);
    try { localStorage.setItem(CLE_AFFICHAGE, JSON.stringify(a)); } catch { /* ignoré */ }
  };

  const notifier = useCallback((texte: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, texte }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  /* Modération (animateurs) */
  const moderer = useCallback(async (action: string, identite?: string, extra: Record<string, string> = {}) => {
    const res = await fetch("/api/livekit/moderation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: infos.id, action, identite, ...extra }),
    });
    const r = (await res.json().catch(() => ({}))) as { erreur?: string };
    if (!res.ok) notifier(r.erreur ?? "Action impossible.");
    return res.ok;
  }, [infos.id, notifier]);

  /* Canal de la salle : messages, annonces, demandes, documents */
  const recevoir = useCallback((paquet: Paquet, de?: Participant) => {
    if (!de) return;
    if (paquet.t === "msg") {
      setMessages((m) => [...m.slice(-300), {
        id: paquet.id, texte: String(paquet.texte).slice(0, 1000), de: de.identity, deNom: de.name || "Participant",
        deRole: attr(de, "role"), a: paquet.a, aNom: paquet.aNom, ts: paquet.ts || Date.now(), mien: false,
      }]);
      if (paquet.a) notifier(`🔒 Message privé de ${de.name || "un participant"}`);
    } else if (!estAnimateur(de)) {
      return; // les commandes suivantes ne viennent que des animateurs
    } else if (paquet.t === "suppr") {
      setMessages((m) => m.filter((x) => x.id !== paquet.id));
    } else if (paquet.t === "annonce") {
      setAnnonce(String(paquet.texte).slice(0, 300));
    } else if (paquet.t === "demande") {
      setDemande(paquet.quoi === "camera" ? "camera" : "micro");
    } else if (paquet.t === "documents") {
      setVersionDocs((v) => v + 1);
      notifier("📄 Nouveau document disponible");
    }
  }, [notifier]);
  const { send } = useDataChannel("cefolive", (msg) => {
    try { recevoir(JSON.parse(new TextDecoder().decode(msg.payload)) as Paquet, msg.from); } catch { /* ignoré */ }
  });
  const envoyer = useCallback(async (p: Paquet, destinataires?: string[]) => {
    if (destinataires && destinataires.length === 0) { notifier("Personne à qui envoyer ce message."); return false; }
    try {
      await send(new TextEncoder().encode(JSON.stringify(p)), { reliable: true, topic: "cefolive", destinationIdentities: destinataires });
    } catch {
      return false;
    }
    if (p.t === "msg") {
      setMessages((m) => [...m.slice(-300), { id: p.id, texte: p.texte, de: moi.identity, deNom: moi.name || "Vous", deRole: attr(moi, "role"), a: p.a, aNom: p.aNom, ts: p.ts, mien: true }]);
    } else if (p.t === "suppr") {
      setMessages((m) => m.filter((x) => x.id !== p.id));
    } else if (p.t === "annonce") {
      setAnnonce(p.texte);
    }
    return true;
  }, [send, moi, notifier]);

  /* Chronomètre */
  useEffect(() => {
    const t = window.setInterval(() => setEcoule(Math.floor((Date.now() - debut) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [debut]);

  /* Événements : parole, admission, demandes, mains levées */
  const precedents = useRef<Record<string, Record<string, string>>>({});
  useEffect(() => {
    const surAttributs = (changes: Record<string, string>, p: Participant) => {
      const avant = precedents.current[p.identity] ?? {};
      precedents.current[p.identity] = { ...p.attributes };
      if (p.identity === moi.identity) {
        if (changes.attente === "0" && avant.attente === "1") notifier("L'animateur vous a admis(e) dans la salle.");
        if (changes.attente === "1" && avant.attente !== "1") notifier("L'animateur vous a renvoyé(e) en salle d'attente.");
        if (changes.parole === "1" && avant.parole !== "1") notifier("Vous avez la parole : vous pouvez activer votre micro.");
        if (changes.parole === "0" && avant.parole === "1") notifier("La parole vous a été retirée.");
        if (changes.ecran === "1" && avant.ecran !== "1") notifier("Vous pouvez partager votre écran.");
        if ("demande" in changes && !changes.demande && avant.demande === "ecran" && changes.ecran !== "1") notifier("Votre demande de partage d'écran n'a pas été acceptée.");
        if (changes.role === "animateur" && avant.role !== "animateur") notifier("Vous êtes désormais co-animateur.");
        if (changes.role === "participant" && avant.role === "animateur") notifier("Vous n'êtes plus co-animateur.");
        if ("main" in changes && !changes.main && avant.main) notifier("Votre main a été baissée.");
      } else if (animateur) {
        if (changes.main && !avant.main) notifier(`✋ ${p.name || "Un participant"} lève la main`);
        if (changes.demande === "ecran" && avant.demande !== "ecran") notifier(`🖥️ ${p.name || "Un participant"} demande à partager son écran`);
        if (changes.attente === "1" && avant.attente !== "1") notifier(`${p.name || "Quelqu'un"} attend en salle d'attente`);
      }
    };
    const surArrivee = (p: Participant) => {
      precedents.current[p.identity] = { ...p.attributes };
      if (!animateur) return;
      if (attr(p, "attente") === "1") notifier(`${p.name || "Quelqu'un"} attend en salle d'attente`);
      else if (estCamera(p)) notifier(`📷 ${p.name} est connectée`);
      else if (estStudio(p)) notifier("📡 Le studio diffuse dans la salle");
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

  /* Messages non lus */
  const nonLus = panneau === "chat" ? 0 : Math.max(0, messages.length - lus);
  if (panneau === "chat" && lus !== messages.length) setLus(messages.length);

  /* Vidéos */
  const tracks = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }],
    { updateOnlyOn: [RoomEvent.ActiveSpeakersChanged], onlySubscribed: false },
  );
  const visibles = tracks.filter((t) => attr(t.participant, "attente") !== "1" || t.participant.identity === moi.identity)
    // une caméra ou le studio sans image n'occupe pas de place
    .filter((t) => !(estCamera(t.participant) || estStudio(t.participant)) || !!t.publication)
    .filter((t) => !affichage.sansVideo || t.source === Track.Source.ScreenShare || (t.publication && !t.publication.isMuted) || t.participant.identity === moi.identity);
  const partage = visibles.find((t) => t.source === Track.Source.ScreenShare);
  const cameras = visibles.filter((t) => t.source === Track.Source.Camera);
  const cible = meta.projecteur ?? epingle;
  const focusCible = cible
    ? visibles.find((t) => t.participant.identity === cible && t.source === Track.Source.ScreenShare) ?? visibles.find((t) => t.participant.identity === cible)
    : undefined;
  const orateur = cameras.find((t) => t.participant.identity === parlants[0]?.identity && t.participant.identity !== moi.identity)
    ?? cameras.find((t) => estAnimateur(t.participant)) ?? cameras[0];
  const focus = focusCible ?? partage ?? (affichage.disposition === "intervenant" && cameras.length > 1 ? orateur : undefined);
  const autres = visibles.filter((t) => t !== focus);
  const vertical = affichage.bande === "gauche" || affichage.bande === "droite";

  const attente = participants.filter((p) => attr(p, "attente") === "1");
  const mains = participants.filter((p) => attr(p, "main"));
  const demandesEcran = participants.filter((p) => attr(p, "demande") === "ecran");
  const humains = participants.filter((p) => !estCamera(p) && !estStudio(p));

  const leverMain = async () => {
    await moi.setAttributes({ main: mainLevee ? "" : String(Date.now()) }).catch(() => notifier("Impossible de lever la main."));
  };
  const demanderEcran = async () => {
    await moi.setAttributes({ demande: jaiDemande ? "" : "ecran" }).catch(() => notifier("Demande impossible."));
    if (!jaiDemande) notifier("Demande envoyée à l'animateur.");
  };
  const basculerEnregistrement = async () => {
    const res = await fetch("/api/livekit/enregistrement", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: infos.id, action: enregistrement ? "arreter" : "demarrer" }),
    });
    const r = (await res.json().catch(() => ({}))) as { erreur?: string };
    notifier(res.ok ? (enregistrement ? "Enregistrement arrêté : le replay sera disponible sur la page de la session." : "Enregistrement démarré.") : r.erreur ?? "Enregistrement impossible.");
  };
  const terminerPourTous = async () => {
    if (!window.confirm("Terminer la session pour tous les participants ?")) return;
    if (await moderer("terminer")) room.disconnect();
  };
  const quitter = async () => {
    if (infos.mode === "appel") {
      const restants = participants.filter((p) => p.identity !== moi.identity).length;
      if (restants === 0) await createClient().from("appels").update({ statut: "termine" }).eq("id", infos.id);
    }
    room.disconnect();
  };
  const accepterDemande = async () => {
    const quoi = demande;
    setDemande(null);
    try {
      if (quoi === "camera") await moi.setCameraEnabled(true);
      else await moi.setMicrophoneEnabled(true);
    } catch {
      notifier("Impossible d'activer l'appareil : vérifiez les autorisations du navigateur.");
    }
  };
  const pleinEcran = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const copierInvitation = async () => {
    const texte = `Rejoignez « ${infos.titre} » sur CeFoPExD Live.\n${window.location.origin}/visio/rejoindre?code=${infos.code ?? ""}\nCode : ${infos.code ?? ""}`;
    await navigator.clipboard?.writeText(texte).catch(() => {});
    notifier("Invitation copiée : collez-la dans un message.");
  };
  const annoncer = async () => {
    const m = window.prompt("Annonce affichée en haut de l'écran de tous (laisser vide pour retirer) :", annonce);
    if (m !== null) await envoyer({ t: "annonce", texte: m.trim().slice(0, 300) });
  };

  const ctx: CtxSalle = {
    session: infos.id, titre: infos.titre, code: infos.code, animateur: animateur && session, moi: moi.identity, meta,
    epingle, epingler: setEpingle, moderer, notifier, envoyer,
    ecrirePrive: (p) => { setDestinataire(p.identity); setPanneau("chat"); },
    ouvrirMenu: (x, y, p) => setMenuCtx({ x, y, p }),
  };

  const duree = `${Math.floor(ecoule / 3600) ? `${Math.floor(ecoule / 3600)}:` : ""}${String(Math.floor((ecoule % 3600) / 60)).padStart(2, "0")}:${String(ecoule % 60).padStart(2, "0")}`;
  const basculer = (p: Panneau) => setPanneau((x) => (x === p ? null : p));
  const TITRES: Record<Panneau, string> = {
    chat: "Discussion", participants: `Participants (${humains.length})`, documents: "Documents de la session",
    cameras: "Caméras et studio", parametres: "Paramètres", infos: "Informations",
  };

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
    <Contexte.Provider value={ctx}>
      <LayoutContextProvider>
        <div className={`vz-scene ${panneau ? "has-panel" : ""} ${affichage.miroir ? "" : "lv-sans-miroir"}`}>
          <header className="vz-top">
            <div className="vz-top-title">
              <strong>{infos.titre}</strong>
              <span>{duree} · <Users size={13} /> {humains.length}{infos.code ? ` · ${infos.code}` : ""}</span>
            </div>
            <div className="vz-top-badges">
              {enregistrement && <span className="vz-rec"><Circle size={10} fill="currentColor" /> Enregistrement</span>}
              {session && <span className="lv-badge-mode">{meta.mode === "conference" ? "Mode conférence" : "Mode réunion"}</span>}
              {session && meta.attente && animateur && <span className="lv-badge-mode vz-hide-sm"><Hourglass size={12} /> Salle d&#39;attente</span>}
              {animateur && session && <span className="vz-host vz-hide-sm">Animateur</span>}
              <button type="button" className="vz-chip" onClick={() => setAffichage({ ...affichage, disposition: affichage.disposition === "galerie" ? "intervenant" : "galerie" })}>
                {affichage.disposition === "galerie" ? <><Presentation size={14} /> Intervenant</> : <><LayoutGrid size={14} /> Galerie</>}
              </button>
              <button type="button" className="vz-chip vz-hide-sm" onClick={pleinEcran} aria-label="Plein écran"><Maximize size={14} /></button>
              <button type="button" className="vz-chip" onClick={() => basculer("infos")} aria-label="Informations"><Info size={14} /></button>
            </div>
          </header>

          {annonce && (
            <div className="lv-annonce" role="status">
              <Megaphone size={16} /> <span>{annonce}</span>
              {animateur && <button type="button" onClick={() => envoyer({ t: "annonce", texte: "" })} aria-label="Retirer l'annonce"><X size={14} /></button>}
            </div>
          )}

          <div className="vz-stage">
            {focus ? (
              <div className={`lv-focus-zone bande-${affichage.bande} taille-${affichage.taille}`}>
                {autres.length > 0 && (
                  <div className="lv-bande">
                    <CarouselLayout tracks={autres} orientation={vertical ? "vertical" : "horizontal"}><Vignette /></CarouselLayout>
                  </div>
                )}
                <div className="lv-focus"><Vignette trackRef={focus} grand /></div>
              </div>
            ) : (
              <GridLayout tracks={visibles} className={`lv-grille taille-${affichage.taille}`}><Vignette /></GridLayout>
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
                <strong>{TITRES[panneau]}</strong>
                <button type="button" onClick={() => setPanneau(null)} aria-label="Fermer"><X size={18} /></button>
              </header>
              {panneau === "chat" && (
                <PanneauChat messages={messages} participants={participants} actif={discussionOuverte}
                  destinataire={destinataire} setDestinataire={setDestinataire}
                  supprimer={(id) => envoyer({ t: "suppr", id })} />
              )}
              {panneau === "participants" && <PanneauParticipants participants={participants} />}
              {panneau === "documents" && <PanneauDocuments membre={infos.membre} version={versionDocs} />}
              {panneau === "cameras" && animateur && <PanneauCameras participants={participants} />}
              {panneau === "parametres" && <PanneauParametres affichage={affichage} setAffichage={setAffichage} />}
              {panneau === "infos" && (
                <div className="lv-infos">
                  <h3>{infos.titre}</h3>
                  {infos.code && <p className="lv-infos-code">Code : <strong>{infos.code}</strong></p>}
                  {infos.code && <button type="button" className="lv-btn-panneau" onClick={copierInvitation}><Copy size={15} /> Copier l&#39;invitation (lien + code)</button>}
                  <ul>
                    <li><ShieldCheck size={14} /> {meta.mode === "conference" ? "Mode conférence : la parole est donnée par l'animateur." : "Mode réunion : chacun peut parler."}</li>
                    <li><MessageSquare size={14} /> Discussion {discussionOuverte ? "ouverte" : "fermée par l'animateur"}.</li>
                    <li><MonitorUp size={14} /> Partage d&#39;écran : {meta.ecranTous ? "tout le monde" : "animateurs et personnes autorisées"}.</li>
                  </ul>
                  <p className="lv-param-aide">Astuces : clic droit (ou appui long) sur une vignette pour ses options · double-clic pour l&#39;épingler en grand.</p>
                </div>
              )}
            </aside>
          )}

          <footer className="vz-bar">
            <div className="vz-bar-group">
              <TrackToggle source={Track.Source.Microphone} showIcon disabled={!peutPublier} className="vz-btn" title="Micro"><span>Micro</span></TrackToggle>
              <TrackToggle source={Track.Source.Camera} showIcon disabled={!peutPublier} className="vz-btn" title="Caméra"><span>Caméra</span></TrackToggle>
              {peutPartager && peutPublier ? (
                <TrackToggle source={Track.Source.ScreenShare} showIcon captureOptions={{ audio: true, selfBrowserSurface: "include" }} className="vz-btn vz-hide-sm" title="Partager l'écran"><span>Écran</span></TrackToggle>
              ) : session && (
                <button type="button" className={`vz-btn vz-hide-sm ${jaiDemande ? "is-on" : ""}`} onClick={demanderEcran} title="Demander à partager son écran">
                  <MonitorUp size={20} /><span>{jaiDemande ? "Demandé" : "Écran"}</span>
                </button>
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
              <button type="button" className={`vz-btn ${panneau === "chat" ? "is-on" : ""}`} onClick={() => basculer("chat")} title="Discussion">
                <MessageSquare size={20} /><span>Chat</span>{nonLus > 0 && <i className="vz-dot">{nonLus}</i>}
              </button>
              <button type="button" className={`vz-btn ${panneau === "participants" ? "is-on" : ""}`} onClick={() => basculer("participants")} title="Participants">
                <Users size={20} /><span>{humains.length}</span>
                {animateur && attente.length + mains.length + demandesEcran.length > 0 && <i className="vz-dot">{attente.length + mains.length + demandesEcran.length}</i>}
              </button>
              {session && (
                <button type="button" className={`vz-btn vz-hide-sm ${panneau === "documents" ? "is-on" : ""}`} onClick={() => basculer("documents")} title="Documents">
                  <FileText size={20} /><span>Docs</span>
                </button>
              )}
              <div className="vz-pop">
                <button type="button" className="vz-btn" onClick={() => setMenuPlus((m) => !m)} title="Plus d'options"><MoreVertical size={20} /><span>Plus</span></button>
                {menuPlus && (
                  <div className="vz-pop-menu vz-plus" onClick={() => setMenuPlus(false)}>
                    {session && <button type="button" onClick={() => setPanneau("documents")}><FileText size={15} /> Documents et vidéos</button>}
                    <button type="button" onClick={() => setPanneau("parametres")}><Settings size={15} /> Paramètres : caméra, micro, affichage</button>
                    {!peutPartager && session && <button type="button" onClick={demanderEcran}><MonitorUp size={15} /> {jaiDemande ? "Annuler ma demande de partage" : "Demander à partager mon écran"}</button>}
                    {infos.code && <button type="button" onClick={copierInvitation}><Copy size={15} /> Copier l&#39;invitation</button>}
                    {animateur && session && (
                      <>
                        <span className="lv-menu-titre">Animation</span>
                        <button type="button" onClick={() => setPanneau("cameras")}><Camera size={15} /> Caméras (8) et studio OBS / HDMI</button>
                        <button type="button" onClick={basculerEnregistrement}>{enregistrement ? <><Square size={15} /> Arrêter l&#39;enregistrement</> : <><Circle size={15} /> Enregistrer (replay)</>}</button>
                        {meta.mode === "conference"
                          ? <button type="button" onClick={() => moderer("mode", undefined, { valeur: "reunion" })}><Mic size={15} /> Passer en mode réunion (tout le monde parle)</button>
                          : <button type="button" onClick={() => moderer("mode", undefined, { valeur: "conference" })}><Presentation size={15} /> Passer en mode conférence</button>}
                        <button type="button" onClick={() => moderer("couper_tous")}><MicOff size={15} /> Couper tous les micros</button>
                        <button type="button" onClick={() => moderer("couper_cameras")}><VideoOff size={15} /> Couper toutes les caméras</button>
                        <button type="button" onClick={() => moderer("baisser_toutes")}><Hand size={15} /> Baisser toutes les mains</button>
                        {attente.length > 0 && <button type="button" onClick={() => moderer("admettre_tous")}><Users size={15} /> Admettre la salle d&#39;attente ({attente.length})</button>}
                        <button type="button" onClick={() => moderer("attente", undefined, { valeur: meta.attente ? "0" : "1" })}><Hourglass size={15} /> {meta.attente ? "Désactiver" : "Activer"} la salle d&#39;attente</button>
                        <button type="button" onClick={() => moderer("chat", undefined, { valeur: meta.chat === false ? "1" : "0" })}>{meta.chat === false ? <><MessageSquare size={15} /> Ouvrir la discussion</> : <><MessageSquareOff size={15} /> Fermer la discussion aux participants</>}</button>
                        <button type="button" onClick={() => moderer("ecran_tous", undefined, { valeur: meta.ecranTous ? "0" : "1" })}><MonitorUp size={15} /> {meta.ecranTous ? "Réserver le partage d'écran aux animateurs" : "Autoriser le partage d'écran à tous"}</button>
                        <button type="button" onClick={annoncer}><Megaphone size={15} /> Annonce à tous</button>
                        {meta.projecteur && <button type="button" onClick={() => moderer("projecteur")}><Presentation size={15} /> Retirer l&#39;affichage pour tous</button>}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="vz-bar-group">
              <button type="button" className="vz-btn is-leave" onClick={quitter}><LogOut size={20} /><span>Quitter</span></button>
              {animateur && session && <button type="button" className="vz-btn is-end" onClick={terminerPourTous}><PhoneOff size={20} /><span>Terminer</span></button>}
            </div>
          </footer>

          {menuCtx && <MenuParticipant participant={menuCtx.p} x={menuCtx.x} y={menuCtx.y} fermer={() => setMenuCtx(null)} />}

          {demande && (
            <div className="lv-demande" role="alertdialog" aria-label="Demande de l'animateur">
              <p>L&#39;animateur vous demande d&#39;{demande === "camera" ? "activer votre caméra" : "ouvrir votre micro"}.</p>
              <div>
                <button type="button" className="lv-mini-btn is-principal" onClick={accepterDemande}>{demande === "camera" ? "Activer la caméra" : "Ouvrir le micro"}</button>
                <button type="button" className="lv-mini-btn" onClick={() => setDemande(null)}>Plus tard</button>
              </div>
            </div>
          )}

          <RoomAudioRenderer />
          <StartAudio label="Cliquez pour activer le son" className="vz-start-audio" />
          <EtatConnexion />
        </div>
      </LayoutContextProvider>
    </Contexte.Provider>
  );
}
