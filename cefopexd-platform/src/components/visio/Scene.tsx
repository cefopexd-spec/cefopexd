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
  Camera, ChevronLeft, Globe2, ChevronRight, Circle, Copy, Download, ImageUp, Type, FileText, Hand, Hourglass, Info, LayoutGrid, LogOut, Maximize, Megaphone, MessageSquare, MessageSquareOff,
  Mic, MicOff, MonitorUp, MoreVertical, PhoneOff, Presentation, Settings, ShieldCheck, Smile, Square, Users, VideoOff, X,
  LayoutDashboard, PanelBottom, PanelLeft, PanelRight, PanelTop, Check, Lock, Pin, Loader2, Smartphone,
} from "lucide-react";
import Telephone from "./Telephone";
import { createClient } from "@/lib/supabase/client";
import { ouvrirAuxInvites } from "@/app/visio/actions";
import { FORMATS_PRESENTABLES, lireFichier, presentationPossible, Presentateur, type EtatPresentation } from "./presentation";
import { demarrerEnregistrementLocal, enregistrementLocalPossible, partagerVideo, telechargerVideo, type EnregistreurLocal, type VideoPrete } from "./enregistrementLocal";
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
const DISPOSITIONS = [
  { cle: "galerie", disposition: "galerie" as const, bande: undefined, libelle: "Mosaïque : tous pareils", Icone: LayoutGrid },
  { cle: "bas", disposition: "intervenant" as const, bande: "bas" as const, libelle: "Intervenant en grand, autres en bas", Icone: PanelBottom },
  { cle: "haut", disposition: "intervenant" as const, bande: "haut" as const, libelle: "Intervenant en grand, autres en haut", Icone: PanelTop },
  { cle: "gauche", disposition: "intervenant" as const, bande: "gauche" as const, libelle: "Intervenant en grand, autres à gauche", Icone: PanelLeft },
  { cle: "droite", disposition: "intervenant" as const, bande: "droite" as const, libelle: "Intervenant en grand, autres à droite", Icone: PanelRight },
];
const CLE_AFFICHAGE = "cefolive-affichage";

/* =============================================
   CeFoPExD Visio — SCÈNE DE LA SALLE
   Vidéos (galerie, intervenant, vignettes en haut / bas / gauche / droite, miniatures ou grandes),
   épingler, afficher en grand pour tous, partage d'écran, caméras supplémentaires, studio,
   discussion publique et privée, documents, mains levées, réactions, demandes,
   modération complète par clic droit sur chaque participant.
   ============================================= */
export default function Scene({ infos, role, chatActif, options, surTerminee, souhait }: {
  infos: InfosSalle; role: string; chatActif: boolean; surTerminee?: () => void;
  options?: { attente: boolean; parole: boolean; ecranTous?: boolean; micro?: boolean; camera?: boolean };
  souhait?: { camera: boolean; micro: boolean; cameraId?: string; microId?: string };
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
  const [menuAff, setMenuAff] = useState(false);
  const [menuPlus, setMenuPlus] = useState(false);
  const [tel, setTel] = useState<"camera" | "controle" | null>(null);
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

  // Admis depuis la salle d'attente : la caméra (et le micro, si l'organisateur le permet)
  // s'allument selon le choix fait avant d'entrer
  const etaitEnAttente = useRef(!!options?.attente);
  useEffect(() => {
    if (enAttente) { etaitEnAttente.current = true; return; }
    if (!etaitEnAttente.current || !permissions?.canPublish) return;
    etaitEnAttente.current = false;
    const allumer = async () => {
      if ((souhait?.camera ?? true) && options?.camera !== false) {
        await moi.setCameraEnabled(true, souhait?.cameraId ? { deviceId: souhait.cameraId } : undefined).catch(() => {});
      }
      if ((souhait?.micro ?? true) && options?.micro !== false) {
        await moi.setMicrophoneEnabled(true, souhait?.microId ? { deviceId: souhait.microId } : undefined).catch(() => {});
      }
    };
    void allumer();
  }, [enAttente, permissions?.canPublish, moi, souhait?.camera, souhait?.micro, souhait?.cameraId, souhait?.microId, options?.camera, options?.micro]);
  const jaiDemandeEnreg = attr(moi, "demande") === "enregistrer";
  const peutEnregRef = useRef(false);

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
        if (changes.appel && changes.appel !== avant.appel) {
          setDemande(changes.appel.startsWith("camera") ? "camera" : "micro");
          try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignoré */ }
        }
        if (changes.attente === "0" && avant.attente === "1") notifier("L'animateur vous a admis(e) dans la salle.");
        if (changes.attente === "1" && avant.attente !== "1") notifier("L'animateur vous a renvoyé(e) en salle d'attente.");
        if (changes.parole === "1" && avant.parole !== "1") notifier("Vous avez la parole : vous pouvez activer votre micro.");
        if (changes.parole === "0" && avant.parole === "1") notifier("La parole vous a été retirée.");
        if (changes.ecran === "1" && avant.ecran !== "1") notifier("Vous pouvez partager votre écran.");
        if ("demande" in changes && !changes.demande && avant.demande === "ecran" && changes.ecran !== "1") notifier("Votre demande de partage d'écran n'a pas été acceptée.");
        if ("demande" in changes && !changes.demande && avant.demande === "enregistrer") window.setTimeout(() => { if (!peutEnregRef.current) notifier("Votre demande d'enregistrement n'a pas été acceptée."); }, 800);
        if (changes.role === "animateur" && avant.role !== "animateur") notifier("Vous êtes désormais co-animateur.");
        if (changes.role === "participant" && avant.role === "animateur") notifier("Vous n'êtes plus co-animateur.");
        if ("main" in changes && !changes.main && avant.main) notifier("Votre main a été baissée.");
      } else if (animateur) {
        if (changes.main && !avant.main) notifier(`✋ ${p.name || "Un participant"} lève la main`);
        if (changes.demande === "ecran" && avant.demande !== "ecran") notifier(`🖥️ ${p.name || "Un participant"} demande à partager son écran`);
        if (changes.demande === "enregistrer" && avant.demande !== "enregistrer") notifier(`⏺ ${p.name || "Un participant"} demande à enregistrer la réunion`);
        if (changes.enregistre === "1" && avant.enregistre !== "1") notifier(`🔴 ${p.name || "Un participant"} enregistre la réunion sur son appareil`);
        if ("enregistre" in changes && !changes.enregistre && avant.enregistre === "1") notifier(`${p.name || "Un participant"} a arrêté son enregistrement`);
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
  // Affichage imposé par l'organisateur à tous (sinon, le choix de chacun)
  const vue: Affichage = meta.affichage ? { ...affichage, ...meta.affichage } : affichage;
  const imposerAffichage = (a: Affichage | null) =>
    moderer("affichage", undefined, { valeur: a ? JSON.stringify({ disposition: a.disposition, bande: a.bande, taille: a.taille }) : "" });
  const changerAffichage = (a: Affichage) => {
    setAffichage(a);
    if (animateur && meta.affichage) void imposerAffichage(a);
  };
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
  const focus = focusCible ?? partage ?? (vue.disposition === "intervenant" && cameras.length > 1 ? orateur : undefined);
  const autres = visibles.filter((t) => t !== focus);
  const vertical = vue.bande === "gauche" || vue.bande === "droite";
  const verrouAff = !!meta.affichage && !animateur;

  const attente = participants.filter((p) => attr(p, "attente") === "1");
  const mains = participants.filter((p) => attr(p, "main"));
  const demandesEcran = participants.filter((p) => attr(p, "demande") === "ecran");
  const demandesEnreg = participants.filter((p) => attr(p, "demande") === "enregistrer");
  const humains = participants.filter((p) => !estCamera(p) && !estStudio(p));

  const leverMain = async () => {
    await moi.setAttributes({ main: mainLevee ? "" : String(Date.now()) }).catch(() => notifier("Impossible de lever la main."));
  };
  const demanderEcran = async () => {
    await moi.setAttributes({ demande: jaiDemande ? "" : "ecran" }).catch(() => notifier("Demande impossible."));
    if (!jaiDemande) notifier("Demande envoyée à l'animateur.");
  };
  // Enregistrement sur cet ordinateur (sans serveur) : vidéo téléchargée à l'arrêt
  const enregLocal = useRef<EnregistreurLocal | null>(null);
  const [enregLocalActif, setEnregLocalActif] = useState(false);
  const enregistrementVisible = enregistrement || participants.some((p) => p.attributes?.enregistre === "1");
  // Seul l'organisateur (et les co-animateurs) décide qui enregistre ; en appel, chacun peut enregistrer
  const peutEnregistrer = animateur || infos.mode === "appel" || !!meta.enregistreurs?.includes(moi.identity);
  const autoriseAvant = useRef(peutEnregistrer);
  useEffect(() => {
    peutEnregRef.current = peutEnregistrer;
    if (peutEnregistrer && !autoriseAvant.current && !animateur) notifier("L'organisateur vous autorise à enregistrer la réunion (Plus → Enregistrer sur cet appareil).");
    if (!peutEnregistrer && autoriseAvant.current && enregLocal.current) { enregLocal.current.arreter(); notifier("L'organisateur a retiré l'autorisation d'enregistrer : votre vidéo est enregistrée jusqu'ici."); }
    autoriseAvant.current = peutEnregistrer;
  }, [peutEnregistrer, animateur, notifier]);
  const demanderEnregistrement = async () => {
    await moi.setAttributes({ demande: jaiDemandeEnreg ? "" : "enregistrer" }).catch(() => notifier("Demande impossible."));
    if (!jaiDemandeEnreg) notifier("Demande envoyée à l'organisateur.");
  };

  // Rappel à l'organisateur tant que la réunion n'est pas enregistrée : 1 min après l'entrée, puis toutes les 10 min
  const [rappelEnreg, setRappelEnreg] = useState(false);
  const prochainRappel = useRef(0);
  useEffect(() => {
    if (!animateur || !session) return;
    if (!prochainRappel.current) prochainRappel.current = Date.now() + 60_000;
    const t = window.setInterval(() => {
      if (Date.now() >= prochainRappel.current) { setRappelEnreg(true); prochainRappel.current = Date.now() + 10 * 60_000; }
    }, 5000);
    return () => window.clearInterval(t);
  }, [animateur, session]);
  const plusTard = () => { setRappelEnreg(false); prochainRappel.current = Date.now() + 10 * 60_000; };
  const [videoPrete, setVideoPrete] = useState<VideoPrete | null>(null);
  const [ouverteInvites, setOuverteInvites] = useState(false);
  const basculerEnregistrementLocal = () => {
    if (enregLocal.current) { enregLocal.current.arreter(); return; }
    if (!peutEnregistrer) return notifier("Demandez à l'organisateur l'autorisation d'enregistrer.");
    if (!enregistrementLocalPossible()) return notifier("Cet appareil ne permet pas l'enregistrement : mettez à jour le navigateur (Chrome, Safari, Edge ou Firefox).");
    try {
      enregLocal.current = demarrerEnregistrementLocal({
        room,
        titre: infos.titre,
        surFin: (video, erreur) => {
          enregLocal.current = null;
          setEnregLocalActif(false);
          moi.setAttributes({ enregistre: "" }).catch(() => {});
          if (video) { setVideoPrete(video); telechargerVideo(video); }
          else notifier(erreur ?? "Enregistrement interrompu.");
        },
      });
      setEnregLocalActif(true);
      moi.setAttributes({ enregistre: "1" }).catch(() => {});
      notifier("Enregistrement démarré sur cet appareil. Gardez la salle ouverte jusqu'à l'arrêt.");
    } catch {
      enregLocal.current = null;
      notifier("Enregistrement impossible sur cet appareil.");
    }
  };
  useEffect(() => () => { void enregLocal.current?.arreter(); }, []);

  const basculerEnregistrement = async () => {
    const res = await fetch("/api/livekit/enregistrement", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: infos.id, action: enregistrement ? "arreter" : "demarrer" }),
    });
    const r = (await res.json().catch(() => ({}))) as { erreur?: string };
    notifier(res.ok ? (enregistrement ? "Enregistrement arrêté : le replay sera disponible sur la page de la session." : "Enregistrement démarré.") : r.erreur ?? "Enregistrement impossible.");
  };
  /* Avant de partir : l'enregistrement en cours est arrêté et la vidéo enregistrée sur cet appareil */
  const finirEnregistrementLocal = async () => {
    if (!enregLocal.current) return;
    notifier("Enregistrement de la vidéo sur cet appareil…");
    await enregLocal.current.arreter();
  };
  // Fermer l'onglet pendant un enregistrement : le navigateur demande confirmation
  useEffect(() => {
    if (!enregLocalActif) return;
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avertir);
    return () => window.removeEventListener("beforeunload", avertir);
  }, [enregLocalActif]);
  const [confirmFin, setConfirmFin] = useState(false);
  const [finEnCours, setFinEnCours] = useState(false);
  const terminerPourTous = async (definitif: boolean) => {
    setFinEnCours(true);
    await finirEnregistrementLocal();
    if (enregistrement) await fetch("/api/livekit/enregistrement", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: infos.id, action: "arreter" }),
    }).catch(() => {});
    surTerminee?.();
    const ok = await moderer("terminer", undefined, definitif ? { valeur: "definitif" } : {});
    setFinEnCours(false);
    setConfirmFin(false);
    if (ok) room.disconnect();
  };
  const quitter = async () => {
    await finirEnregistrementLocal();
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
    } catch (e) {
      const refus = /permission|NotAllowed|denied/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e));
      notifier(refus
        ? `Le navigateur bloque ${quoi === "camera" ? "la caméra" : "le micro"} : touchez le cadenas à côté de l'adresse du site, autorisez-${quoi === "camera" ? "la" : "le"}, puis réessayez.`
        : "Impossible d'activer l'appareil : vérifiez qu'aucune autre application ne l'utilise.");
    }
  };
  const pleinEcran = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const copierInvitation = async () => {
    const texte = `Rejoignez « ${infos.titre} » sur CeFoPExD Visio.\n${window.location.origin}/visio/rejoindre?code=${infos.code ?? ""}\nCode : ${infos.code ?? ""}`;
    await navigator.clipboard?.writeText(texte).catch(() => {});
    notifier("Invitation copiée : collez-la dans un message.");
  };
  const annoncer = async () => {
    const m = window.prompt("Annonce affichée en haut de l'écran de tous (laisser vide pour retirer) :", annonce);
    if (m !== null) await envoyer({ t: "annonce", texte: m.trim().slice(0, 300) });
  };

  // Présenter une image, un PDF ou un texte à tous (diffusé comme un partage d'écran)
  const presentateur = useRef<Presentateur | null>(null);
  const choixFichier = useRef<HTMLInputElement>(null);
  const [presentation, setPresentation] = useState<EtatPresentation | null>(null);
  const [saisieTexte, setSaisieTexte] = useState<string | null>(null);
  const [preparation, setPreparation] = useState(false);
  const peutPresenter = peutPartager && peutPublier;
  const obtenirPresentateur = () => {
    if (!presentateur.current) presentateur.current = new Presentateur(room, moi.name || infos.nom || "un participant", setPresentation);
    return presentateur.current;
  };
  const presenterFichier = useCallback(async (fichier: Blob, nom: string) => {
    if (!peutPresenter) { notifier("Demandez d'abord à l'animateur l'autorisation de présenter."); return; }
    if (!presentationPossible()) { notifier("Ce navigateur ne permet pas de présenter : mettez-le à jour."); return; }
    setPreparation(true);
    try {
      await obtenirPresentateur().presenter(await lireFichier(fichier, nom));
      notifier("Présentation affichée en grand pour tous les participants.");
    } catch (e) {
      notifier(e instanceof Error ? e.message : "Présentation impossible.");
    } finally {
      setPreparation(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peutPresenter, notifier]);
  const presenterTexte = async (texte: string) => {
    if (!texte.trim()) return;
    setSaisieTexte(null);
    try { await obtenirPresentateur().presenter({ genre: "texte", nom: "Texte", texte: texte.trim().slice(0, 4000) }); notifier("Texte affiché en grand pour tous."); }
    catch { notifier("Présentation impossible."); }
  };
  useEffect(() => { if (!peutPresenter && presentateur.current?.actif) void presentateur.current.arreter(); }, [peutPresenter]);
  useEffect(() => () => { presentateur.current?.detacher(); void presentateur.current?.arreter(); }, []);

  const ctx: CtxSalle = {
    peutPresenter, presenterFichier,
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
              {enregLocalActif
                ? <button type="button" className="vz-rec is-bouton" onClick={basculerEnregistrementLocal} title="Arrêter l'enregistrement et enregistrer la vidéo sur cet appareil"><Square size={10} fill="currentColor" /> Arrêter l&#39;enregistrement</button>
                : enregistrementVisible && <span className="vz-rec" title="Cette réunion est enregistrée"><Circle size={10} fill="currentColor" /> Enregistrement</span>}
              {session && <span className="lv-badge-mode">{meta.mode === "conference" ? "Mode conférence" : "Mode réunion"}</span>}
              {session && meta.attente && animateur && <span className="lv-badge-mode vz-hide-sm"><Hourglass size={12} /> Salle d&#39;attente</span>}
              {animateur && session && <span className="vz-host vz-hide-sm">Animateur</span>}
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
              <div className={`lv-focus-zone bande-${vue.bande} taille-${vue.taille}`}>
                {autres.length > 0 && (
                  <div className="lv-bande">
                    <CarouselLayout tracks={autres} orientation={vertical ? "vertical" : "horizontal"}><Vignette /></CarouselLayout>
                  </div>
                )}
                <div className="lv-focus"><Vignette trackRef={focus} grand /></div>
              </div>
            ) : (
              <GridLayout tracks={visibles} className={`lv-grille taille-${vue.taille}`}><Vignette /></GridLayout>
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
              {panneau === "parametres" && <PanneauParametres affichage={vue} setAffichage={changerAffichage} animateur={animateur && session} impose={!!meta.affichage} imposer={imposerAffichage} />}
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
              <TrackToggle source={Track.Source.Microphone} showIcon disabled={!peutPublier} className="vz-btn" data-teinte="micro" title="Micro"><span>Micro</span></TrackToggle>
              <TrackToggle source={Track.Source.Camera} showIcon disabled={!peutPublier} className="vz-btn" data-teinte="camera" title="Caméra"><span>Caméra</span></TrackToggle>
              <button type="button" className={`vz-btn ${panneau === "parametres" ? "is-on" : ""}`} onClick={() => basculer("parametres")} data-teinte="reglages" title="Réglages de la caméra, du micro et du haut-parleur">
                <Settings size={20} /><span>Réglages</span>
              </button>
              {peutPartager && peutPublier ? (
                <TrackToggle source={Track.Source.ScreenShare} showIcon captureOptions={{ audio: true, selfBrowserSurface: "include" }} className="vz-btn vz-hide-sm" data-teinte="ecran" title="Partager l'écran"><span>Écran</span></TrackToggle>
              ) : session && (
                <button type="button" className={`vz-btn vz-hide-sm ${jaiDemande ? "is-on" : ""}`} onClick={demanderEcran} data-teinte="ecran" title="Demander à partager son écran">
                  <MonitorUp size={20} /><span>{jaiDemande ? "Demandé" : "Écran"}</span>
                </button>
              )}
            </div>
            <div className="vz-bar-group">
              {session && (
                <button type="button" className={`vz-btn ${mainLevee ? "is-on" : ""}`} onClick={leverMain} data-teinte="main" title="Lever la main">
                  <Hand size={20} /><span>{mainLevee ? "Baisser" : "Main"}</span>
                </button>
              )}
              <div className="vz-pop">
                <button type="button" className={`vz-btn ${menuAff ? "is-on" : ""}`} onClick={() => { setMenuAff((m) => !m); setMenuPlus(false); setMenuReac(false); }} data-teinte="affichage" title="Affichage : mosaïque, intervenant en grand, position des autres">
                  <LayoutDashboard size={20} /><span>Affichage</span>
                </button>
                {menuAff && (
                  <div className="vz-pop-menu vz-affichage" role="dialog" aria-label="Affichage">
                    <div className="lv-aff-tete">
                      <strong>Affichage</strong>
                      <button type="button" onClick={() => setMenuAff(false)} aria-label="Fermer"><X size={16} /></button>
                    </div>
                    {verrouAff && <p className="lv-aff-note"><Lock size={13} /> L&#39;organisateur a choisi l&#39;affichage pour tous.</p>}
                    <div className="lv-aff-grille" role="group" aria-label="Disposition">
                      {DISPOSITIONS.map((d) => {
                        const actif = d.disposition === "galerie" ? vue.disposition === "galerie" : vue.disposition === "intervenant" && vue.bande === d.bande;
                        return (
                          <button key={d.cle} type="button" disabled={verrouAff} className={actif ? "is-on" : ""}
                            onClick={() => changerAffichage({ ...vue, disposition: d.disposition, bande: d.bande ?? vue.bande })}>
                            <d.Icone size={22} /><span>{d.libelle}</span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="lv-menu-titre">Taille des vignettes</span>
                    <div className="lv-segment" role="group" aria-label="Taille des vignettes">
                      {(["petite", "moyenne", "grande"] as const).map((t) => (
                        <button key={t} type="button" disabled={verrouAff} className={vue.taille === t ? "is-on" : ""} onClick={() => changerAffichage({ ...vue, taille: t })}>
                          {t === "petite" ? "Miniatures" : t === "moyenne" ? "Moyennes" : "Grandes"}
                        </button>
                      ))}
                    </div>
                    <span className="lv-menu-titre">Intervenant en grand écran</span>
                    <div className="lv-aff-liste">
                      <button type="button" className={!epingle && !meta.projecteur ? "is-on" : ""} onClick={() => { setEpingle(null); if (animateur && meta.projecteur) void moderer("projecteur"); }}>
                        <Mic size={15} /><span>Automatique : la personne qui parle</span>{!epingle && !meta.projecteur && <Check size={15} />}
                      </button>
                      {cameras.map((t) => {
                        const id = t.participant.identity;
                        const nom = (t.participant.name || id) + (id === moi.identity ? " (moi)" : "");
                        const pourTous = meta.projecteur === id;
                        return (
                          <div key={id} className="lv-aff-ligne">
                            <button type="button" className={epingle === id || pourTous ? "is-on" : ""}
                              onClick={() => { setEpingle(epingle === id ? null : id); if (vue.disposition === "galerie" && !verrouAff) changerAffichage({ ...vue, disposition: "intervenant" }); }}
                              title="En grand sur mon écran">
                              <Pin size={14} /><span>{nom}</span>{(epingle === id || pourTous) && <Check size={15} />}
                            </button>
                            {animateur && session && (
                              <button type="button" className={`lv-aff-tous ${pourTous ? "is-on" : ""}`} onClick={() => moderer("projecteur", pourTous ? undefined : id)}
                                title={pourTous ? "Retirer l'affichage en grand pour tous" : "Afficher en grand pour tous les participants"}>
                                <Presentation size={14} /> {pourTous ? "Retirer" : "Pour tous"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {animateur && session && (
                      <label className={`lv-impose ${meta.affichage ? "is-on" : ""}`}>
                        <input type="checkbox" checked={!!meta.affichage} onChange={(e) => void imposerAffichage(e.target.checked ? vue : null)} />
                        <span><b>Appliquer cet affichage à tous</b><small>{meta.affichage ? "Tout le monde voit la même disposition que vous." : "Sinon, chacun choisit son affichage."}</small></span>
                      </label>
                    )}
                    <button type="button" className="lv-aff-reglages" onClick={() => { setMenuAff(false); setPanneau("parametres"); }}>
                      <Settings size={15} /> Réglages de la caméra, du micro et du son
                    </button>
                  </div>
                )}
              </div>
              <div className="vz-pop">
                <button type="button" className="vz-btn" onClick={() => setMenuReac((m) => !m)} data-teinte="reagir" title="Réactions"><Smile size={20} /><span>Réagir</span></button>
                {menuReac && <div className="vz-pop-menu vz-reac">{REACTIONS.map((e) => <button key={e} type="button" onClick={() => reagir(e)}>{e}</button>)}</div>}
              </div>
              <button type="button" className={`vz-btn ${panneau === "chat" ? "is-on" : ""}`} onClick={() => basculer("chat")} data-teinte="chat" title="Discussion">
                <MessageSquare size={20} /><span>Chat</span>{nonLus > 0 && <i className="vz-dot">{nonLus}</i>}
              </button>
              <button type="button" className={`vz-btn ${panneau === "participants" ? "is-on" : ""}`} onClick={() => basculer("participants")} data-teinte="participants" title="Participants">
                <Users size={20} /><span>{humains.length}</span>
                {animateur && attente.length + mains.length + demandesEcran.length + demandesEnreg.length > 0 && <i className="vz-dot">{attente.length + mains.length + demandesEcran.length + demandesEnreg.length}</i>}
              </button>
              {animateur && session && (
                <button type="button" className={`vz-btn ${panneau === "cameras" ? "is-on" : ""}`} onClick={() => basculer("cameras")} data-teinte="cameras" title="Caméras (8 téléphones), studio OBS et HDMI">
                  <Camera size={20} /><span>Caméras</span>
                </button>
              )}
              {peutEnregistrer && (
                <button type="button" className={`vz-btn ${enregLocalActif ? "is-rec" : ""}`} onClick={basculerEnregistrementLocal}
                  data-teinte="enreg" title={enregLocalActif ? "Arrêter et enregistrer la vidéo sur cet appareil" : "Enregistrer la réunion sur cet appareil"}>
                  {enregLocalActif ? <Square size={20} /> : <Circle size={20} />}<span>{enregLocalActif ? "Arrêter" : "Enregistrer"}</span>
                </button>
              )}
              {session && (peutPublier || infos.membre) && (
                <button type="button" className={`vz-btn ${tel ? "is-on" : ""}`} onClick={() => setTel(peutPublier ? "camera" : "controle")} data-teinte="cameras"
                  title={animateur ? "Mon téléphone : caméra, ou contrôle de la salle" : "Mon téléphone comme caméra"}>
                  <Smartphone size={20} /><span>Téléphone</span>
                </button>
              )}
              {session && (
                <button type="button" className={`vz-btn ${panneau === "documents" ? "is-on" : ""}`} onClick={() => basculer("documents")} data-teinte="docs" title="Documents">
                  <FileText size={20} /><span>Docs</span>
                </button>
              )}
              <div className="vz-pop">
                <button type="button" className="vz-btn" onClick={() => { setMenuPlus((m) => !m); setMenuAff(false); }} data-teinte="plus" title="Plus d'options"><MoreVertical size={20} /><span>Plus</span></button>
                {menuPlus && (
                  <div className="vz-pop-menu vz-plus" onClick={() => setMenuPlus(false)}>
                    {session && <button type="button" onClick={() => setPanneau("documents")}><FileText size={15} /> Documents et vidéos</button>}
                    <button type="button" onClick={() => setPanneau("parametres")}><Settings size={15} /> Paramètres : caméra, micro, affichage</button>
                    {peutPresenter && <span className="lv-menu-titre">Présenter à tous</span>}
                    {peutPresenter && <button type="button" onClick={() => choixFichier.current?.click()}><ImageUp size={15} /> Présenter une image, une photo ou un PDF</button>}
                    {peutPresenter && <button type="button" onClick={() => setSaisieTexte("")}><Type size={15} /> Présenter un texte</button>}
                    {!peutPartager && session && <button type="button" onClick={demanderEcran}><MonitorUp size={15} /> {jaiDemande ? "Annuler ma demande pour présenter" : "Demander à présenter (écran, image, document)"}</button>}
                    {session && peutPublier && <button type="button" onClick={() => setTel("camera")}><Smartphone size={15} /> Mon téléphone comme caméra (scanner un QR)</button>}
                    {session && infos.membre && <button type="button" onClick={() => setTel("controle")}><Smartphone size={15} /> {animateur ? "Contrôler la salle depuis mon téléphone" : "Ouvrir la salle sur mon téléphone"}</button>}
                    {infos.code && <button type="button" onClick={copierInvitation}><Copy size={15} /> Copier l&#39;invitation</button>}
                    {!peutEnregistrer && session && (
                      <button type="button" onClick={demanderEnregistrement}><Circle size={15} /> {jaiDemandeEnreg ? "Annuler ma demande d'enregistrement" : "Demander à enregistrer la réunion"}</button>
                    )}
                    {animateur && session && (
                      <>
                        <span className="lv-menu-titre">Animation</span>
                        {!infos.publique && !ouverteInvites && (
                          <button type="button" onClick={async () => {
                            const r = await ouvrirAuxInvites(infos.id, false);
                            if (r.ok) setOuverteInvites(true);
                            notifier(r.ok ? "Réunion ouverte : toute personne ayant le lien entre avec son nom." : r.erreur ?? "Modification impossible.");
                          }}><Globe2 size={15} /> Ouvrir aux invités sans compte</button>
                        )}
                        <button type="button" onClick={basculerEnregistrement}>{enregistrement ? <><Square size={15} /> Arrêter l&#39;enregistrement</> : <><Circle size={15} /> Enregistrer sur le serveur (replay)</>}</button>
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
              {animateur && session && <button type="button" className="vz-btn is-end" onClick={() => setConfirmFin(true)}><PhoneOff size={20} /><span>Terminer</span></button>}
            </div>
          </footer>

          {confirmFin && (
            <div className="lv-fin" role="dialog" aria-modal="true" aria-label="Terminer la réunion">
              <div className="lv-fin-carte">
                <span className="lv-fin-ico"><PhoneOff size={24} /></span>
                <h2>Terminer la réunion pour tout le monde ?</h2>
                <p>Tous les participants quittent la salle et ne peuvent plus revenir.</p>
                {(enregLocalActif || enregistrement) && (
                  <p className="lv-fin-note"><Download size={15} /> {enregLocalActif ? "Votre enregistrement est arrêté et la vidéo est enregistrée sur cet appareil (dossier Téléchargements)." : "L'enregistrement sur le serveur est arrêté : le replay sera disponible sur la page de la réunion."}</p>
                )}
                <div className="lv-fin-actions">
                  <button type="button" className="lv-fin-btn is-rouge" disabled={finEnCours} onClick={() => terminerPourTous(true)}>
                    {finEnCours ? <Loader2 size={16} className="spin" /> : <PhoneOff size={16} />} Terminer définitivement
                  </button>
                  {infos.repetee && (
                    <button type="button" className="lv-fin-btn" disabled={finEnCours} onClick={() => terminerPourTous(false)}>
                      Terminer la séance d&#39;aujourd&#39;hui seulement
                    </button>
                  )}
                  <button type="button" className="lv-fin-btn is-neutre" disabled={finEnCours} onClick={() => setConfirmFin(false)}>Annuler</button>
                </div>
                {infos.repetee && <small>« Définitivement » annule aussi les séances des jours suivants.</small>}
              </div>
            </div>
          )}

          {menuCtx && <MenuParticipant participant={menuCtx.p} x={menuCtx.x} y={menuCtx.y} fermer={() => setMenuCtx(null)} />}

          {demande && (
            <div className="lv-demande is-appel" role="alertdialog" aria-label="Demande de l'animateur">
              <span className="lv-appel-ico">{demande === "camera" ? <Camera size={26} /> : <Mic size={26} />}</span>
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
          {rappelEnreg && animateur && !enregistrementVisible && !enregLocalActif && (
            <div className="lv-rappel-enreg" role="alertdialog" aria-label="Enregistrement de la réunion">
              <span className="lv-rappel-point" aria-hidden />
              <p><b>Cette réunion n&#39;est pas encore enregistrée.</b> Voulez-vous l&#39;enregistrer ?</p>
              <div>
                <button type="button" className="lv-mini-btn is-stop" onClick={() => { setRappelEnreg(false); basculerEnregistrementLocal(); }}><Circle size={12} fill="currentColor" /> Enregistrer sur cet appareil</button>
                <button type="button" className="lv-mini-btn" onClick={() => { setRappelEnreg(false); void basculerEnregistrement(); }}>Sur le serveur (replay)</button>
                <button type="button" className="lv-mini-btn" onClick={plusTard}>Plus tard</button>
              </div>
            </div>
          )}
          <input ref={choixFichier} type="file" accept={FORMATS_PRESENTABLES} hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void presenterFichier(f, f.name); e.target.value = ""; }} />
          {(presentation || preparation) && (
            <div className="lv-presente" role="toolbar" aria-label="Ma présentation">
              <span className="lv-presente-nom">{preparation ? "Préparation…" : <>En présentation : <b>{presentation?.nom}</b></>}</span>
              {presentation?.genre === "pdf" && (
                <span className="lv-presente-pages">
                  <button type="button" onClick={() => presentateur.current?.page(-1)} disabled={presentation.page === 1} aria-label="Page précédente"><ChevronLeft size={18} /></button>
                  <em>{presentation.page} / {presentation.pages}</em>
                  <button type="button" onClick={() => presentateur.current?.page(1)} disabled={presentation.page === presentation.pages} aria-label="Page suivante"><ChevronRight size={18} /></button>
                </span>
              )}
              <button type="button" className="lv-mini-btn" onClick={() => choixFichier.current?.click()}><ImageUp size={14} /> Changer</button>
              <button type="button" className="lv-mini-btn is-stop" onClick={() => presentateur.current?.arreter()}><Square size={12} fill="currentColor" /> Arrêter</button>
            </div>
          )}
          {tel && session && (
            <Telephone session={infos.id} identite={moi.identity} peutCamera={peutPublier} membre={infos.membre} animateur={animateur} ouvert={tel} onFermer={() => setTel(null)} />
          )}
          {saisieTexte !== null && (
            <div className="lv-menu-voile" onClick={() => setSaisieTexte(null)}>
              <form className="lv-demande lv-texte" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void presenterTexte(saisieTexte); }}>
                <strong><Type size={16} /> Présenter un texte à tous</strong>
                <textarea autoFocus rows={7} maxLength={4000} value={saisieTexte} onChange={(e) => setSaisieTexte(e.target.value)} placeholder="Ordre du jour, consignes, questions, résumé…" />
                <div>
                  <button type="button" className="lv-mini-btn" onClick={() => setSaisieTexte(null)}>Annuler</button>
                  <button type="submit" className="lv-mini-btn is-principal" disabled={!saisieTexte.trim()}>Afficher en grand</button>
                </div>
              </form>
            </div>
          )}
          {videoPrete && (
            <div className="lv-video-prete" role="dialog" aria-label="Vidéo enregistrée">
              <strong><Download size={16} /> Vidéo enregistrée</strong>
              <p>{videoPrete.nom} · {(videoPrete.blob.size / 1048576).toFixed(1)} Mo</p>
              <p className="lv-video-aide">Ordinateur et Android : dossier « Téléchargements ». iPhone / iPad : touchez « Enregistrer dans Photos ou Fichiers ».</p>
              <div>
                <button type="button" className="lv-mini-btn is-principal" onClick={() => telechargerVideo(videoPrete)}><Download size={14} /> Télécharger</button>
                <button type="button" className="lv-mini-btn" onClick={async () => { if (!(await partagerVideo(videoPrete))) telechargerVideo(videoPrete); }}>Enregistrer dans Photos ou Fichiers</button>
                <button type="button" className="lv-mini-btn" onClick={() => { URL.revokeObjectURL(videoPrete.url); setVideoPrete(null); }}><X size={14} /> Fermer</button>
              </div>
            </div>
          )}
        </div>
      </LayoutContextProvider>
    </Contexte.Provider>
  );
}
