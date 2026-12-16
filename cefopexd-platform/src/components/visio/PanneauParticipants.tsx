"use client";

import { useState } from "react";
import { Track, type Participant } from "livekit-client";
import { Check, Crown, Hand, Mic, MicOff, MonitorUp, MoreHorizontal, UserMinus, Video, VideoOff, X } from "lucide-react";

const attr = (p: Participant, k: string) => p.attributes?.[k] ?? "";

/* =============================================
   PARTICIPANTS : salle d'attente, mains levées, liste et modération
   ============================================= */
export default function PanneauParticipants({
  participants, moi, animateur, attente, mains, moderer,
}: {
  participants: Participant[];
  moi: string;
  animateur: boolean;
  attente: Participant[];
  mains: Participant[];
  moderer: (action: string, identite?: string) => Promise<boolean>;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  const presents = participants.filter((p) => attr(p, "attente") !== "1");
  const tri = [...presents].sort((a, b) => {
    const ra = attr(a, "role") === "animateur" ? 0 : 1;
    const rb = attr(b, "role") === "animateur" ? 0 : 1;
    return ra - rb || (a.name ?? "").localeCompare(b.name ?? "");
  });

  return (
    <div className="vz-people">
      {animateur && attente.length > 0 && (
        <section>
          <h3>Salle d&#39;attente ({attente.length}) <button type="button" className="vz-link" onClick={() => moderer("admettre_tous")}>Tout admettre</button></h3>
          {attente.map((p) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-avatar">{(p.name || "?").charAt(0).toUpperCase()}</span>
              <span className="vz-person-name">{p.name || "Invité"}</span>
              <button type="button" className="vz-mini is-ok" onClick={() => moderer("admettre", p.identity)} title="Admettre"><Check size={15} /></button>
              <button type="button" className="vz-mini is-ko" onClick={() => moderer("refuser", p.identity)} title="Refuser"><X size={15} /></button>
            </div>
          ))}
        </section>
      )}

      {mains.length > 0 && (
        <section>
          <h3><Hand size={14} /> Mains levées ({mains.length})</h3>
          {mains.map((p, i) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-rank">{i + 1}</span>
              <span className="vz-person-name">{p.name || p.identity}</span>
              {animateur && (
                <>
                  <button type="button" className="vz-mini is-ok" onClick={() => moderer("donner_parole", p.identity)} title="Donner la parole"><Mic size={15} /></button>
                  <button type="button" className="vz-mini" onClick={() => moderer("baisser_main", p.identity)} title="Baisser la main"><X size={15} /></button>
                </>
              )}
            </div>
          ))}
        </section>
      )}

      <section>
        <h3>Dans la salle ({presents.length})</h3>
        {tri.map((p) => {
          const micro = p.getTrackPublication(Track.Source.Microphone);
          const camera = p.getTrackPublication(Track.Source.Camera);
          const estAnim = attr(p, "role") === "animateur";
          const parle = attr(p, "parole") === "1";
          const invite = attr(p, "role") === "invite";
          return (
            <div key={p.identity} className={`vz-person ${p.isSpeaking ? "is-speaking" : ""}`}>
              <span className="vz-avatar">{(p.name || "?").charAt(0).toUpperCase()}</span>
              <span className="vz-person-name">
                {p.name || p.identity}{p.identity === moi ? " (vous)" : ""}
                <small>{estAnim ? <><Crown size={11} /> Animateur</> : invite ? "Invité" : parle ? "Participant" : "Auditeur"}</small>
              </span>
              {attr(p, "main") && <Hand size={15} className="vz-hand" />}
              {micro && !micro.isMuted ? <Mic size={15} /> : <MicOff size={15} className="vz-off" />}
              {camera && !camera.isMuted ? <Video size={15} /> : <VideoOff size={15} className="vz-off" />}
              {animateur && p.identity !== moi && (
                <div className="vz-pop">
                  <button type="button" className="vz-mini" onClick={() => setMenu(menu === p.identity ? null : p.identity)} aria-label="Actions"><MoreHorizontal size={15} /></button>
                  {menu === p.identity && (
                    <div className="vz-pop-menu vz-person-menu" onClick={() => setMenu(null)}>
                      <button type="button" onClick={() => moderer("couper_micro", p.identity)}><MicOff size={14} /> Couper le micro</button>
                      <button type="button" onClick={() => moderer("couper_camera", p.identity)}><VideoOff size={14} /> Couper la caméra</button>
                      <button type="button" onClick={() => moderer("arreter_ecran", p.identity)}><MonitorUp size={14} /> Arrêter son partage d&#39;écran</button>
                      {!estAnim && (parle
                        ? <button type="button" onClick={() => moderer("retirer_parole", p.identity)}><MicOff size={14} /> Retirer la parole</button>
                        : <button type="button" onClick={() => moderer("donner_parole", p.identity)}><Mic size={14} /> Donner la parole</button>)}
                      {!estAnim && <button type="button" onClick={() => moderer("autoriser_ecran", p.identity)}><MonitorUp size={14} /> Autoriser le partage d&#39;écran</button>}
                      {!estAnim && !invite && <button type="button" onClick={() => moderer("promouvoir", p.identity)}><Crown size={14} /> Nommer co-animateur</button>}
                      <button type="button" className="is-danger" onClick={() => window.confirm(`Retirer ${p.name} de la session ? Il ne pourra plus revenir.`) && moderer("exclure", p.identity)}><UserMinus size={14} /> Retirer de la session</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
