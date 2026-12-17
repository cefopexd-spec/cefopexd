"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Participant } from "livekit-client";
import { Lock, Megaphone, Reply, Send, Trash2 } from "lucide-react";
import { estAnimateur, estCamera, estStudio, useSalle, type Message } from "./contexte";

const maintenant = () => Date.now();
const nouvelId = () => `${maintenant().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* =============================================
   DISCUSSION DE LA SALLE
   - à tout le monde, aux animateurs seulement, ou en privé à une personne
   - l'animateur répond en privé, supprime un message, publie une annonce
   Les messages vivent le temps de la session.
   ============================================= */
export default function PanneauChat({
  messages, participants, actif, destinataire, setDestinataire, supprimer,
}: {
  messages: Message[];
  participants: Participant[];
  actif: boolean;
  destinataire: string;
  setDestinataire: (d: string) => void;
  supprimer: (id: string) => void;
}) {
  const c = useSalle();
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const personnes = participants.filter((p) => p.identity !== c.moi && !estCamera(p) && !estStudio(p) && p.attributes?.attente !== "1");
  const animateurs = participants.filter((p) => estAnimateur(p) && p.identity !== c.moi);
  const peutEcrire = actif || c.animateur;

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const m = texte.trim();
    if (!m) return;
    setEnvoi(true);
    const id = nouvelId();
    const ts = maintenant();
    let ok: boolean;
    if (destinataire === "tous") {
      ok = await c.envoyer({ t: "msg", id, texte: m, ts });
    } else if (destinataire === "animateurs") {
      ok = await c.envoyer({ t: "msg", id, texte: m, a: "animateurs", aNom: "Animateurs", ts }, animateurs.map((p) => p.identity));
    } else {
      const cible = personnes.find((p) => p.identity === destinataire);
      ok = !!cible && await c.envoyer({ t: "msg", id, texte: m, a: cible.identity, aNom: cible.name || "Participant", ts }, [cible.identity]);
    }
    setEnvoi(false);
    if (ok) setTexte(""); else c.notifier("Message non envoyé.");
  };

  const annoncer = async () => {
    const m = window.prompt("Annonce affichée en haut de l'écran de tous les participants (laisser vide pour retirer) :", "");
    if (m === null) return;
    await c.envoyer({ t: "annonce", texte: m.trim().slice(0, 300) });
  };

  return (
    <div className="vz-chat">
      <div className="vz-chat-list">
        {messages.length === 0 && <p className="vz-empty">Écrivez à tout le monde, aux animateurs ou en privé. Clic droit sur un participant → « Message privé ».</p>}
        {messages.map((m) => {
          const prive = !!m.a;
          return (
            <div key={m.id} className={`vz-msg ${m.mien ? "is-mine" : ""} ${prive ? "is-prive" : ""}`}>
              <strong>
                {m.mien ? "Vous" : m.deNom}{m.deRole === "animateur" && !m.mien ? " · animateur" : ""}
                {prive && <em><Lock size={10} /> {m.mien ? `privé à ${m.aNom}` : m.a === "animateurs" ? "aux animateurs" : "privé"}</em>}
              </strong>
              <p>{m.texte}</p>
              <footer>
                <time>{new Date(m.ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>
                {!m.mien && peutEcrire && personnes.some((p) => p.identity === m.de) && (
                  <button type="button" onClick={() => setDestinataire(m.de)} title="Répondre en privé"><Reply size={12} /> Répondre</button>
                )}
                {c.animateur && !prive && <button type="button" onClick={() => supprimer(m.id)} title="Supprimer pour tous"><Trash2 size={12} /></button>}
              </footer>
            </div>
          );
        })}
        <div ref={fin} />
      </div>
      {peutEcrire ? (
        <form className="vz-chat-form lv-chat-form" onSubmit={envoyer}>
          <div className="lv-chat-dest">
            <label htmlFor="lv-dest">À :</label>
            <select id="lv-dest" value={destinataire} onChange={(e) => setDestinataire(e.target.value)}>
              <option value="tous">Tout le monde</option>
              {!c.animateur && animateurs.length > 0 && <option value="animateurs">Animateurs seulement (question)</option>}
              {personnes.length > 0 && (
                <optgroup label="Message privé à…">
                  {personnes.map((p) => <option key={p.identity} value={p.identity}>{p.name || "Participant"}</option>)}
                </optgroup>
              )}
            </select>
            {c.animateur && <button type="button" className="lv-chat-annonce" onClick={annoncer} title="Publier une annonce"><Megaphone size={15} /></button>}
          </div>
          <div className="lv-chat-saisie">
            <input value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={1000} aria-label="Message"
              placeholder={destinataire === "tous" ? "Écrire à tout le monde…" : "Écrire en privé…"} />
            <button type="submit" disabled={!texte.trim() || envoi} aria-label="Envoyer"><Send size={16} /></button>
          </div>
        </form>
      ) : (
        <p className="vz-empty">L&#39;animateur a fermé la discussion écrite.</p>
      )}
    </div>
  );
}
