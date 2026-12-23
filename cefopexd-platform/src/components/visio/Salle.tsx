"use client";

import "@livekit/components-styles";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LiveKitRoom, PreJoin, type LocalUserChoices } from "@livekit/components-react";
import { DisconnectReason } from "livekit-client";
import { AlertTriangle, Loader2, PhoneOff, RotateCcw } from "lucide-react";

/* Identifiant de cet appareil : le même compte peut être connecté sur le téléphone et l'ordinateur à la fois */
function appareil() {
  try {
    let a = localStorage.getItem("cefopexd.appareil");
    if (!a) { a = crypto.randomUUID().replace(/-/g, "").slice(0, 8); localStorage.setItem("cefopexd.appareil", a); }
    return a;
  } catch {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  }
}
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
  code?: string;        // code CeFoPExD Visio de la session
  publique?: boolean;   // lien public : les invités sans compte remplissent un formulaire
  protege?: boolean;    // mot de passe demandé
  coordonnees?: boolean;// e-mail ou téléphone exigé des invités
  animateur?: boolean;  // l'animateur n'a ni formulaire ni mot de passe
  repetee?: boolean;    // réunion sur plusieurs jours
};
type Identite = { prenom: string; nomFamille: string; email: string; telephone: string; motDePasse: string };
type Reponse = {
  jeton: string; url: string; role?: "animateur" | "participant" | "invite"; identite?: string; type?: string;
  options?: { micro: boolean; camera: boolean; chat: boolean; attente: boolean; parole: boolean; ecranTous?: boolean };
  erreur?: string; cle?: boolean; nom?: boolean; motDePasse?: boolean;
};

/* Message en français, compréhensible par tous */
function messageConnexion(e: unknown) {
  const m = e instanceof Error ? e.message : String(e ?? "");
  if (/invalid token|unauthorized|401/i.test(m)) return "La salle n'a pas pu s'ouvrir : le serveur de visioconférence refuse les clés du site. L'administrateur doit vérifier les clés LiveKit (clé et secret du même projet), puis redéployer.";
  if (/permission|NotAllowed/i.test(m)) return "Accès à la caméra ou au micro refusé : autorisez-les dans le navigateur, puis réessayez.";
  if (/client initiated|aborted|cancel/i.test(m)) return "La connexion à la salle a été interrompue avant d'aboutir (page quittée ou rechargée, écran verrouillé, ou réseau coupé un instant). Appuyez sur « Réessayer ».";
  if (/network|fetch|signal connection|timeout/i.test(m)) return "Connexion impossible : vérifiez Internet, puis réessayez.";
  return m || "Connexion impossible.";
}

export default function Salle({ infos, directement = false, onFin }: { infos: InfosSalle; directement?: boolean; onFin?: () => void }) {
  const formulaire = infos.mode === "session" && !infos.animateur && (!infos.membre || !!infos.protege);
  const [phase, setPhase] = useState<"identite" | "preparation" | "connexion" | "salle" | "fin" | "erreur">(directement ? "connexion" : formulaire ? "identite" : "preparation");
  const [ident, setIdent] = useState<Identite>({ prenom: "", nomFamille: "", email: "", telephone: "", motDePasse: "" });
  const [erreurForm, setErreurForm] = useState("");
  const [erreur, setErreur] = useState("");
  const [terminee, setTerminee] = useState(false);
  const termineeRef = useRef(false);
  const [acces, setAcces] = useState<Reponse | null>(null);
  const [choix, setChoix] = useState<LocalUserChoices | null>(null);
  const essais = useRef(0);

  const rejoindre = useCallback(async (c?: LocalUserChoices) => {
    setPhase("connexion");
    setErreur("");
    if (c) setChoix(c);
    try {
      const res = await fetch("/api/livekit/jeton", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(infos.mode === "appel" ? { appel: infos.id, appareil: appareil() } : { session: infos.id, nom: c?.username, appareil: appareil(), ...ident }),
      });
      const r = (await res.json()) as Reponse;
      if (!res.ok && (r.nom || r.motDePasse) && formulaire) {
        setErreurForm(r.erreur ?? "Vérifiez vos informations.");
        setPhase("identite");
        return;
      }
      if (!res.ok) throw new Error(r.erreur ?? "Connexion refusée.");
      setAcces(r);
      setPhase("salle");
      essais.current += 1;
    } catch (e) {
      setErreur(messageConnexion(e));
      setPhase("erreur");
    }
  }, [infos.id, infos.mode, ident, formulaire]);

  // Appel accepté depuis la sonnerie : connexion immédiate
  const lance = useRef(false);
  useEffect(() => {
    if (!directement || lance.current) return;
    lance.current = true;
    rejoindre({ username: infos.nom, audioEnabled: true, videoEnabled: !!infos.video, audioDeviceId: "", videoDeviceId: "" });
  }, [directement, rejoindre, infos.nom, infos.video]);

  if (phase === "identite") {
    const invite = !infos.membre;
    const valider = (e: React.FormEvent) => {
      e.preventDefault();
      if (invite && (!ident.prenom.trim() || !ident.nomFamille.trim())) return setErreurForm("Indiquez votre prénom et votre nom.");
      if (invite && infos.coordonnees !== false && !ident.email.trim() && !ident.telephone.trim()) return setErreurForm("Indiquez votre e-mail ou votre numéro de téléphone.");
      if (infos.protege && ident.motDePasse.length < 4) return setErreurForm("Saisissez le mot de passe de la réunion.");
      setErreurForm("");
      setPhase("preparation");
    };
    const champ = (k: keyof Identite) => ({ value: ident[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setIdent({ ...ident, [k]: e.target.value }) });
    return (
      <div className="vz-prejoin lv-entree">
        <form className="lv-entree-carte" onSubmit={valider}>
          <span className="lv-entree-kicker">CeFoPExD Visio</span>
          <h1>{infos.titre}</h1>
          <p>{invite ? "Présentez-vous pour rejoindre la réunion : l'organisateur verra votre nom." : "Cette réunion est protégée par un mot de passe."}</p>
          {invite && (
            <div className="lv-entree-grille">
              <label><span>Prénom *</span><input required maxLength={60} autoComplete="given-name" {...champ("prenom")} /></label>
              <label><span>Nom *</span><input required maxLength={60} autoComplete="family-name" {...champ("nomFamille")} /></label>
              <label><span>E-mail{infos.coordonnees !== false ? " ou téléphone *" : ""}</span><input type="email" maxLength={160} autoComplete="email" {...champ("email")} placeholder="vous@exemple.com" /></label>
              <label><span>Téléphone</span><input type="tel" maxLength={25} autoComplete="tel" {...champ("telephone")} placeholder="+228 …" /></label>
            </div>
          )}
          {infos.protege && (
            <label className="lv-entree-mdp"><span>Mot de passe de la réunion *</span><input type="password" maxLength={40} autoComplete="off" {...champ("motDePasse")} /></label>
          )}
          {erreurForm && <p className="form-error" role="alert">{erreurForm}</p>}
          <button type="submit" className="lv-btn-principal lv-btn-grand">Continuer</button>
          {invite && <p className="lv-entree-note">Vous avez un compte CeFoPExD ? <Link href={`/connexion?next=/classe/${infos.id}/salle`}>Connectez-vous</Link>.</p>}
        </form>
      </div>
    );
  }

  if (phase === "preparation") {
    return (
      <div className="vz-prejoin" data-lk-theme="default">
        <div className="vz-prejoin-head">
          <span>{infos.mode === "appel" ? (infos.video ? "Appel vidéo" : "Appel vocal") : "Avant d'entrer dans la salle"}</span>
          <h1>{infos.titre}</h1>
          <p>Vérifiez votre caméra et votre micro, puis rejoignez.</p>
        </div>
        <PreJoin
          defaults={{ username: infos.nom || `${ident.prenom} ${ident.nomFamille}`.trim(), videoEnabled: infos.mode === "appel" ? !!infos.video : true, audioEnabled: true }}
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
          <button type="button" className="btn-hero-primary btn-sm" onClick={() => {
            essais.current = 0;
            if (directement || choix) rejoindre(choix ?? { username: infos.nom, audioEnabled: true, videoEnabled: !!infos.video, audioDeviceId: "", videoDeviceId: "" });
            else setPhase(formulaire ? "identite" : "preparation");
          }}><RotateCcw size={15} /> Réessayer</button>
          <Link href={infos.retour} className="btn-hero-ghost btn-sm">Retour</Link>
        </div>
      </div>
    );
  }

  if (phase === "fin" || !acces) {
    return (
      <div className="vz-etat">
        <PhoneOff size={36} />
        <p>{infos.mode === "appel" ? "Appel terminé." : terminee ? "La réunion est terminée. Merci de votre participation." : "Vous avez quitté la salle."}</p>
        {terminee && infos.mode === "session" && <p className="vz-etat-aide">Les enregistrements faits sur cet appareil sont dans le dossier Téléchargements.</p>}
        <div className="g-actions">
          {infos.mode === "session" && !terminee && <button type="button" className="btn-hero-primary btn-sm" onClick={() => rejoindre(choix ?? undefined)}><RotateCcw size={15} /> Revenir dans la salle</button>}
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
      onDisconnected={(raison) => {
        // Salle fermée par l'organisateur (ou par moi avec « Terminer ») : pas de retour possible
        if (termineeRef.current || raison === DisconnectReason.ROOM_DELETED) setTerminee(true);
        setPhase("fin");
        onFin?.();
      }}
      onConnected={() => { essais.current = 0; }}
      onError={(e) => {
        // Connexion coupée pendant son ouverture (coupure réseau, page en arrière-plan…) : on réessaie seul, 2 fois
        const m = e instanceof Error ? e.message : String(e ?? "");
        if (/client initiated|aborted|cancel/i.test(m) && essais.current < 3 && document.visibilityState === "visible") {
          setAcces(null);
          rejoindre(choix ?? undefined);
          return;
        }
        setErreur(messageConnexion(e));
        setPhase("erreur");
      }}
      data-lk-theme="default"
      className="vz-room"
    >
      <Scene surTerminee={() => { termineeRef.current = true; }} infos={infos} role={acces.role ?? "participant"} chatActif={infos.mode === "appel" || acces.role === "animateur" || !!o?.chat} options={o}
        souhait={choix ? { camera: choix.videoEnabled, micro: choix.audioEnabled, cameraId: choix.videoDeviceId || undefined, microId: choix.audioDeviceId || undefined } : undefined} />
    </LiveKitRoom>
  );
}
