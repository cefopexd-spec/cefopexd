"use client";

import "@livekit/components-styles";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LiveKitRoom, PreJoin, type LocalUserChoices } from "@livekit/components-react";
import { AlertTriangle, Loader2, PhoneOff, RotateCcw } from "lucide-react";
import Scene from "./Scene";

/* =============================================
   SALLE VIDÉO (LiveKit Cloud) — cours, réunions, événements et appels
   1. préparation : choix de la caméra et du micro, aperçu
   2. demande d'un jeton au serveur (droits vérifiés)
   3. connexion à la salle
   ============================================= */
export type InfosSalle = {
  mode: "session" | "appel";
  id: string;
  titre: string;
  nom: string;          // nom affiché (vide pour un invité sans compte)
  membre: boolean;
  retour: string;
  video?: boolean;      // appel vidéo ou vocal
};
type Reponse = {
  jeton: string; url: string; role?: "animateur" | "participant" | "invite"; identite?: string; type?: string;
  options?: { micro: boolean; camera: boolean; chat: boolean; attente: boolean; parole: boolean };
  erreur?: string; cle?: boolean; nom?: boolean;
};

export default function Salle({ infos, directement = false, onFin }: { infos: InfosSalle; directement?: boolean; onFin?: () => void }) {
  const [phase, setPhase] = useState<"preparation" | "connexion" | "salle" | "fin" | "erreur">(directement ? "connexion" : "preparation");
  const [erreur, setErreur] = useState("");
  const [acces, setAcces] = useState<Reponse | null>(null);
  const [choix, setChoix] = useState<LocalUserChoices | null>(null);

  const rejoindre = useCallback(async (c?: LocalUserChoices) => {
    setPhase("connexion");
    setErreur("");
    if (c) setChoix(c);
    try {
      const res = await fetch("/api/livekit/jeton", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(infos.mode === "appel" ? { appel: infos.id } : { session: infos.id, nom: c?.username }),
      });
      const r = (await res.json()) as Reponse;
      if (!res.ok) throw new Error(r.erreur ?? "Connexion refusée.");
      setAcces(r);
      setPhase("salle");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Connexion impossible.");
      setPhase("erreur");
    }
  }, [infos.id, infos.mode]);

  // Appel accepté depuis la sonnerie : connexion immédiate
  const lance = useRef(false);
  useEffect(() => {
    if (!directement || lance.current) return;
    lance.current = true;
    rejoindre({ username: infos.nom, audioEnabled: true, videoEnabled: !!infos.video, audioDeviceId: "", videoDeviceId: "" });
  }, [directement, rejoindre, infos.nom, infos.video]);

  if (phase === "preparation") {
    return (
      <div className="vz-prejoin" data-lk-theme="default">
        <div className="vz-prejoin-head">
          <span>{infos.mode === "appel" ? (infos.video ? "Appel vidéo" : "Appel vocal") : "Avant d'entrer dans la salle"}</span>
          <h1>{infos.titre}</h1>
          <p>Vérifiez votre caméra et votre micro, puis rejoignez.</p>
        </div>
        <PreJoin
          defaults={{ username: infos.nom, videoEnabled: infos.mode === "appel" ? !!infos.video : true, audioEnabled: true }}
          onSubmit={rejoindre}
          onValidate={(v) => v.username.trim().length >= 2}
          joinLabel="Rejoindre maintenant"
          micLabel="Micro"
          camLabel="Caméra"
          userLabel="Votre nom (visible par tous)"
          persistUserChoices
        />
      </div>
    );
  }

  if (phase === "connexion") {
    return <div className="vz-etat"><Loader2 size={36} className="spin" /><p>Connexion à la salle…</p></div>;
  }

  if (phase === "erreur") {
    return (
      <div className="vz-etat is-error">
        <AlertTriangle size={36} />
        <p>{erreur}</p>
        <div className="g-actions">
          <button type="button" className="btn-hero-primary btn-sm" onClick={() => setPhase(directement ? "connexion" : "preparation")}><RotateCcw size={15} /> Réessayer</button>
          <Link href={infos.retour} className="btn-hero-ghost btn-sm">Retour</Link>
        </div>
      </div>
    );
  }

  if (phase === "fin" || !acces) {
    return (
      <div className="vz-etat">
        <PhoneOff size={36} />
        <p>{infos.mode === "appel" ? "Appel terminé." : "Vous avez quitté la salle."}</p>
        <div className="g-actions">
          {infos.mode === "session" && <button type="button" className="btn-hero-primary btn-sm" onClick={() => rejoindre(choix ?? undefined)}><RotateCcw size={15} /> Revenir dans la salle</button>}
          <Link href={infos.retour} className="btn-hero-ghost btn-sm">Retour</Link>
        </div>
      </div>
    );
  }

  const o = acces.options;
  const peutParler = infos.mode === "appel" || acces.role === "animateur" || !!o?.parole;
  return (
    <LiveKitRoom
      serverUrl={acces.url}
      token={acces.jeton}
      connect
      audio={peutParler && !o?.attente && (choix?.audioEnabled ?? true) && (acces.role === "animateur" || infos.mode === "appel" || o?.micro !== false)
        ? (choix?.audioDeviceId ? { deviceId: choix.audioDeviceId } : true) : false}
      video={peutParler && !o?.attente && (choix?.videoEnabled ?? !!infos.video) && (acces.role === "animateur" || infos.mode === "appel" || o?.camera !== false)
        ? (choix?.videoDeviceId ? { deviceId: choix.videoDeviceId } : true) : false}
      options={{ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true }}
      onDisconnected={() => {
        setPhase("fin");
        onFin?.();
      }}
      onError={(e) => {
        setErreur(e.message);
        setPhase("erreur");
      }}
      data-lk-theme="default"
      className="vz-room"
    >
      <Scene infos={infos} role={acces.role ?? "participant"} chatActif={infos.mode === "appel" || acces.role === "animateur" || !!o?.chat} />
    </LiveKitRoom>
  );
}
