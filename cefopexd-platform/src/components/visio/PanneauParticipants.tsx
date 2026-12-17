"use client";

import { useState } from "react";
import { Track, type Participant } from "livekit-client";
import { Camera, Check, Circle, Crown, Hand, Mic, MicOff, MonitorUp, MoreHorizontal, Search, Video, VideoOff, X } from "lucide-react";
import { attr, estAnimateur, estCamera, estStudio, useSalle } from "./contexte";

/* =============================================
   PARTICIPANTS : salle d'attente, demandes, mains levées, caméras, liste
   Clic droit (ou « ⋯ ») sur une personne = toutes les commandes.
   ============================================= */
export default function PanneauParticipants({ participants }: { participants: Participant[] }) {
  const c = useSalle();
  const [filtre, setFiltre] = useState("");
  const attente = participants.filter((p) => attr(p, "attente") === "1");
  const demandes = participants.filter((p) => attr(p, "demande") === "ecran");
  const demandesEnreg = participants.filter((p) => attr(p, "demande") === "enregistrer");
  const mains = participants.filter((p) => attr(p, "main")).sort((a, b) => Number(attr(a, "main")) - Number(attr(b, "main")));
  const sources = participants.filter((p) => estCamera(p) || estStudio(p));
  const presents = participants
    .filter((p) => attr(p, "attente") !== "1" && !estCamera(p) && !estStudio(p))
    .filter((p) => !filtre || (p.name ?? "").toLowerCase().includes(filtre.toLowerCase()))
    .sort((a, b) => (estAnimateur(a) ? 0 : 1) - (estAnimateur(b) ? 0 : 1) || (a.name ?? "").localeCompare(b.name ?? ""));

  const menu = (e: React.MouseEvent, p: Participant) => {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    c.ouvrirMenu(e.type === "contextmenu" ? e.clientX : r.left, e.type === "contextmenu" ? e.clientY : r.bottom + 4, p);
  };

  const ligne = (p: Participant) => {
    const micro = p.getTrackPublication(Track.Source.Microphone);
    const camera = p.getTrackPublication(Track.Source.Camera);
    const role = estAnimateur(p) ? <><Crown size={11} /> Animateur</> : attr(p, "role") === "invite" ? "Invité" : attr(p, "parole") === "1" ? "Participant" : "Auditeur";
    return (
      <div key={p.identity} className={`vz-person ${p.isSpeaking ? "is-speaking" : ""}`} onContextMenu={(e) => menu(e, p)}>
        <span className="vz-avatar">{(p.name || "?").charAt(0).toUpperCase()}</span>
        <span className="vz-person-name">{p.name || p.identity}{p.identity === c.moi ? " (vous)" : ""}<small>{role}</small></span>
        {attr(p, "main") && <Hand size={15} className="vz-hand" />}
        {p.getTrackPublication(Track.Source.ScreenShare) && <MonitorUp size={15} />}
        {micro && !micro.isMuted ? <Mic size={15} /> : <MicOff size={15} className="vz-off" />}
        {camera && !camera.isMuted ? <Video size={15} /> : <VideoOff size={15} className="vz-off" />}
        <button type="button" className="vz-mini" onClick={(e) => menu(e, p)} aria-label="Actions"><MoreHorizontal size={15} /></button>
      </div>
    );
  };

  return (
    <div className="vz-people">
      {c.animateur && attente.length > 0 && (
        <section>
          <h3>Salle d&#39;attente ({attente.length}) <button type="button" className="vz-link" onClick={() => c.moderer("admettre_tous")}>Tout admettre</button></h3>
          {attente.map((p) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-avatar">{(p.name || "?").charAt(0).toUpperCase()}</span>
              <span className="vz-person-name">{p.name || "Invité"}<small>{attr(p, "role") === "invite" ? "Invité sans compte" : "Membre"}</small></span>
              <button type="button" className="vz-mini is-ok" onClick={() => c.moderer("admettre", p.identity)} title="Admettre"><Check size={15} /></button>
              <button type="button" className="vz-mini is-ko" onClick={() => c.moderer("refuser", p.identity)} title="Refuser"><X size={15} /></button>
            </div>
          ))}
        </section>
      )}

      {c.animateur && demandesEnreg.length > 0 && (
        <section>
          <h3><Circle size={14} /> Demandes d&#39;enregistrement ({demandesEnreg.length})</h3>
          {demandesEnreg.map((p) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-person-name">{p.name || p.identity}</span>
              <button type="button" className="vz-mini is-ok" onClick={() => c.moderer("autoriser_enregistrement", p.identity)} title="Autoriser à enregistrer"><Check size={15} /></button>
              <button type="button" className="vz-mini is-ko" onClick={() => c.moderer("refuser_demande", p.identity)} title="Refuser"><X size={15} /></button>
            </div>
          ))}
        </section>
      )}

      {c.animateur && demandes.length > 0 && (
        <section>
          <h3><MonitorUp size={14} /> Demandes de partage d&#39;écran ({demandes.length})</h3>
          {demandes.map((p) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-person-name">{p.name || p.identity}</span>
              <button type="button" className="vz-mini is-ok" onClick={() => c.moderer("autoriser_ecran", p.identity)} title="Accepter"><Check size={15} /></button>
              <button type="button" className="vz-mini is-ko" onClick={() => c.moderer("refuser_demande", p.identity)} title="Refuser"><X size={15} /></button>
            </div>
          ))}
        </section>
      )}

      {mains.length > 0 && (
        <section>
          <h3><Hand size={14} /> Mains levées ({mains.length}) {c.animateur && <button type="button" className="vz-link" onClick={() => c.moderer("baisser_toutes")}>Tout baisser</button>}</h3>
          {mains.map((p, i) => (
            <div key={p.identity} className="vz-person">
              <span className="vz-rank">{i + 1}</span>
              <span className="vz-person-name">{p.name || p.identity}</span>
              {c.animateur && (
                <>
                  <button type="button" className="vz-mini is-ok" onClick={() => c.moderer("donner_parole", p.identity)} title="Donner la parole"><Mic size={15} /></button>
                  <button type="button" className="vz-mini" onClick={() => c.moderer("baisser_main", p.identity)} title="Baisser la main"><X size={15} /></button>
                </>
              )}
            </div>
          ))}
        </section>
      )}

      {sources.length > 0 && (
        <section>
          <h3><Camera size={14} /> Caméras et studio ({sources.length})</h3>
          {sources.map((p) => (
            <div key={p.identity} className="vz-person" onContextMenu={(e) => menu(e, p)}>
              <span className="vz-avatar"><Camera size={14} /></span>
              <span className="vz-person-name">{p.name}</span>
              <button type="button" className="vz-mini" onClick={(e) => menu(e, p)} aria-label="Actions"><MoreHorizontal size={15} /></button>
            </div>
          ))}
        </section>
      )}

      <section>
        <h3>Dans la salle ({presents.length})</h3>
        {participants.length > 8 && (
          <label className="lv-recherche"><Search size={14} /><input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Rechercher un participant" /></label>
        )}
        {presents.map(ligne)}
      </section>
    </div>
  );
}
