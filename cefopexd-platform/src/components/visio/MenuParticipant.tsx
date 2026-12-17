"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RemoteParticipant, Track, type Participant } from "livekit-client";
import {
  Check, Circle, Crown, Hand, Hourglass, MessageSquare, Mic, MicOff, MonitorOff, MonitorUp, Pencil, Pin, PinOff,
  Presentation, Square, UserMinus, Video, VideoOff, Volume2, X,
} from "lucide-react";
import { UUID, attr, estAnimateur, estCamera, estStudio, useSalle } from "./contexte";

function B({ icone, children, onClick, danger }: { icone: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return <button type="button" role="menuitem" className={danger ? "is-danger" : ""} onClick={onClick}>{icone}<span>{children}</span></button>;
}

/* =============================================
   MENU D'UN PARTICIPANT — clic droit sur sa vignette, appui long, ou bouton « ⋯ »
   Toutes les commandes de l'animateur sur une personne, une caméra ou le studio.
   ============================================= */
export default function MenuParticipant({ participant: p, x, y, fermer }: { participant: Participant; x: number; y: number; fermer: () => void }) {
  const c = useSalle();
  const boite = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [volume, setVolume] = useState(() => (p instanceof RemoteParticipant ? Math.round((p.getVolume() ?? 1) * 100) : 100));

  // Le menu reste dans l'écran
  useLayoutEffect(() => {
    const b = boite.current?.getBoundingClientRect();
    if (!b) return;
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - b.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - b.height - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    const echap = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [fermer]);

  const moi = p.identity === c.moi;
  const camera = estCamera(p);
  const studio = estStudio(p);
  const anim = estAnimateur(p);
  const invite = attr(p, "role") === "invite" || !UUID.test(p.identity);
  const micro = p.getTrackPublication(Track.Source.Microphone);
  const cam = p.getTrackPublication(Track.Source.Camera);
  const ecran = p.getTrackPublication(Track.Source.ScreenShare);
  const microOuvert = !!micro && !micro.isMuted;
  const camOuverte = !!cam && !cam.isMuted;
  const parle = attr(p, "parole") === "1";
  const demande = attr(p, "demande");
  const ecranAutorise = attr(p, "ecran") === "1";
  const enProjecteur = c.meta.projecteur === p.identity;

  const agir = (fn: () => unknown) => async () => { fermer(); await fn(); };
  const demander = (quoi: "micro" | "camera") => agir(async () => {
    if (!parle && !anim) await c.moderer("donner_parole", p.identity);
    if (await c.envoyer({ t: "demande", quoi }, [p.identity])) c.notifier(`Demande envoyée à ${p.name || "ce participant"}.`);
  });

  return (
    <>
      <div className="lv-menu-voile" onClick={fermer} onContextMenu={(e) => { e.preventDefault(); fermer(); }} />
      <div ref={boite} className="lv-menu-ctx" role="menu" style={pos} aria-label={`Actions pour ${p.name || p.identity}`}>
        <header>
          <strong>{p.name || p.identity}{moi ? " (vous)" : ""}</strong>
          <small>{camera ? "Caméra de la salle" : studio ? "Studio (OBS / régie)" : anim ? "Animateur" : invite ? "Invité" : parle ? "Participant" : "Auditeur"}</small>
          <button type="button" onClick={fermer} aria-label="Fermer"><X size={14} /></button>
        </header>

        <div className="lv-menu-groupe">
          {c.epingle === p.identity
            ? <B icone={<PinOff size={15} />} onClick={agir(() => c.epingler(null))}>Désépingler</B>
            : <B icone={<Pin size={15} />} onClick={agir(() => c.epingler(p.identity))}>Épingler en grand (pour moi)</B>}
          {c.animateur && (enProjecteur
            ? <B icone={<Presentation size={15} />} onClick={agir(() => c.moderer("projecteur"))}>Retirer l&#39;affichage pour tous</B>
            : <B icone={<Presentation size={15} />} onClick={agir(() => c.moderer("projecteur", p.identity))}>Afficher en grand pour tous</B>)}
          {!moi && !camera && !studio && <B icone={<MessageSquare size={15} />} onClick={agir(() => c.ecrirePrive(p))}>Envoyer un message privé</B>}
          {!moi && p instanceof RemoteParticipant && (
            <label className="lv-menu-volume">
              <Volume2 size={15} />
              <input type="range" min={0} max={200} step={10} value={volume} aria-label="Volume de ce participant pour moi"
                onChange={(e) => { const v = Number(e.target.value); setVolume(v); p.setVolume(v / 100); }} />
              <em>{volume}%</em>
            </label>
          )}
        </div>

        {c.animateur && !moi && (
          <>
            <div className="lv-menu-groupe">
              <span className="lv-menu-titre">Micro et caméra</span>
              {microOuvert
                ? <B icone={<MicOff size={15} />} onClick={agir(() => c.moderer("couper_micro", p.identity))}>Couper le micro</B>
                : !camera && !studio && <B icone={<Mic size={15} />} onClick={demander("micro")}>Demander d&#39;ouvrir le micro</B>}
              {camOuverte
                ? <B icone={<VideoOff size={15} />} onClick={agir(() => c.moderer("couper_camera", p.identity))}>Couper la caméra</B>
                : !camera && !studio && <B icone={<Video size={15} />} onClick={demander("camera")}>Demander d&#39;activer la caméra</B>}
              {!anim && !camera && !studio && (parle
                ? <B icone={<MicOff size={15} />} onClick={agir(() => c.moderer("retirer_parole", p.identity))}>Retirer la parole</B>
                : <B icone={<Mic size={15} />} onClick={agir(() => c.moderer("donner_parole", p.identity))}>Donner la parole</B>)}
              {attr(p, "main") && <B icone={<Hand size={15} />} onClick={agir(() => c.moderer("baisser_main", p.identity))}>Baisser sa main</B>}
            </div>

            {!camera && !studio && (
              <div className="lv-menu-groupe">
                <span className="lv-menu-titre">Partage d&#39;écran</span>
                {demande === "ecran" && (
                  <>
                    <B icone={<Check size={15} />} onClick={agir(() => c.moderer("autoriser_ecran", p.identity))}>Accepter sa demande de partage</B>
                    <B icone={<X size={15} />} onClick={agir(() => c.moderer("refuser_demande", p.identity))}>Refuser sa demande</B>
                  </>
                )}
                {ecran && <B icone={<MonitorOff size={15} />} onClick={agir(() => c.moderer("arreter_ecran", p.identity))}>Arrêter son partage d&#39;écran</B>}
                {!anim && (ecranAutorise
                  ? <B icone={<MonitorOff size={15} />} onClick={agir(() => c.moderer("retirer_ecran", p.identity))}>Retirer l&#39;autorisation de partager</B>
                  : demande !== "ecran" && <B icone={<MonitorUp size={15} />} onClick={agir(() => c.moderer("autoriser_ecran", p.identity))}>Autoriser à partager son écran</B>)}
              </div>
            )}

            {!camera && !studio && !anim && (
              <div className="lv-menu-groupe">
                <span className="lv-menu-titre">Enregistrement</span>
                {demande === "enregistrer" && <B icone={<X size={15} />} onClick={agir(() => c.moderer("refuser_demande", p.identity))}>Refuser sa demande d&#39;enregistrer</B>}
                {c.meta.enregistreurs?.includes(p.identity)
                  ? <B icone={<Square size={15} />} onClick={agir(() => c.moderer("retirer_enregistrement", p.identity))}>Retirer l&#39;autorisation d&#39;enregistrer</B>
                  : <B icone={<Circle size={15} />} onClick={agir(() => c.moderer("autoriser_enregistrement", p.identity))}>{demande === "enregistrer" ? "Accepter : autoriser à enregistrer" : "Autoriser à enregistrer la réunion"}</B>}
              </div>
            )}

            <div className="lv-menu-groupe">
              <span className="lv-menu-titre">Gestion</span>
              {!camera && !studio && !invite && (anim
                ? <B icone={<Crown size={15} />} onClick={agir(() => c.moderer("retirer_coanimateur", p.identity))}>Retirer le rôle de co-animateur</B>
                : <B icone={<Crown size={15} />} onClick={agir(() => c.moderer("promouvoir", p.identity))}>Nommer co-animateur</B>)}
              {!camera && !studio && (
                <B icone={<Pencil size={15} />} onClick={agir(() => {
                  const nom = window.prompt("Nouveau nom affiché :", p.name ?? "");
                  if (nom && nom.trim().length >= 2) return c.moderer("renommer", p.identity, { nom: nom.trim() });
                })}>Renommer</B>
              )}
              {!camera && !studio && !anim && <B icone={<Hourglass size={15} />} onClick={agir(() => c.moderer("mettre_attente", p.identity))}>Renvoyer en salle d&#39;attente</B>}
              {camera || studio
                ? <B danger icone={<UserMinus size={15} />} onClick={agir(() => c.moderer("refuser", p.identity))}>Déconnecter {camera ? "cette caméra" : "ce studio"}</B>
                : <B danger icone={<UserMinus size={15} />} onClick={agir(() => window.confirm(`Retirer ${p.name || "ce participant"} de la session ? Il ne pourra plus revenir.`) && c.moderer("exclure", p.identity))}>Retirer de la session</B>}
            </div>
          </>
        )}
      </div>
    </>
  );
}
