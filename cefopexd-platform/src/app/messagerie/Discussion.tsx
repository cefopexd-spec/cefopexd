"use client";

import { useState } from "react";
import { BellOff, Crown, LogOut, Trash2, UserMinus, X } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { categorieMembre, roleLabel } from "@/lib/roles";
import Chat, { type Message } from "./Chat";
import { Avatar } from "./ListeConversations";
import { ajouterMembres, gererMembre, majGroupe, supprimerConversation } from "./actions";
import { nomPersonne, type Personne } from "./donnees";
import { useEnLigne } from "./Presence";

/* =============================================
   UNE DISCUSSION + son panneau d'informations
   (membres, administrateurs, sourdine, mode annonces, quitter)
   ============================================= */
export default function Discussion(props: {
  conversation: { id: string; titre: string; type: string; description: string | null; annonce: boolean; categorie: string; creePar: string; sourdine: boolean };
  moi: string;
  monRole: string;
  sousTitre: string;
  messages: Message[];
  auteurs: Record<string, { nom: string; photo: string | null }>;
  lus: Record<string, string>;
  membres: { id: string; role: string }[];
  personnes: Personne[];
  estDg: boolean;
}) {
  const { conversation: c, moi, monRole, membres, personnes } = props;
  const [infos, setInfos] = useState(false);
  const enLigne = useEnLigne();
  const groupe = c.type === "groupe";
  const admin = monRole === "admin" || c.creePar === moi || props.estDg;
  const parId = new Map(personnes.map((p) => [p.id, p]));
  const autre = !groupe ? membres.find((m) => m.id !== moi)?.id : undefined;
  const ids = new Set(membres.map((m) => m.id));
  const ajoutables = personnes.filter((p) => !ids.has(p.id));

  return (
    <>
      <Chat
        conversationId={c.id}
        moi={moi}
        titre={c.titre}
        sousTitre={props.sousTitre}
        initiaux={props.messages}
        auteurs={props.auteurs}
        groupe={groupe}
        lus={props.lus}
        peutEcrire={!c.annonce || admin}
        estAdmin={groupe && admin}
        autreId={autre}
        onInfos={() => setInfos((v) => !v)}
      />
      {infos && (
        <aside className="chat-info">
          <header>
            <strong>{groupe ? "Infos du groupe" : "Infos du contact"}</strong>
            <button type="button" onClick={() => setInfos(false)} aria-label="Fermer"><X size={18} /></button>
          </header>
          <div className="chat-info-body">
            {!groupe && autre && (
              <div className="chat-info-profile">
                <Avatar p={parId.get(autre)} taille={84} />
                <strong>{nomPersonne(parId.get(autre))}</strong>
                <span>{categorieMembre(parId.get(autre)?.role ?? "").label} · {parId.get(autre)?.filiere ?? parId.get(autre)?.service ?? roleLabel(parId.get(autre)?.role ?? "")}</span>
                <small>{enLigne.has(autre) ? "● En ligne" : "Hors ligne"}</small>
              </div>
            )}

            {groupe && (
              admin ? (
                <ActionForm action={majGroupe} submitLabel="Enregistrer" className="g-form" submitClassName="btn-hero-primary btn-sm">
                  <input type="hidden" name="id" value={c.id} />
                  <label className="field"><span>Nom du groupe</span><input name="titre" defaultValue={c.titre} maxLength={80} required /></label>
                  <label className="field"><span>Description</span><textarea name="description" defaultValue={c.description ?? ""} rows={2} maxLength={300} /></label>
                  <label className="g-check"><input type="checkbox" name="annonce" defaultChecked={c.annonce} /> Seuls les administrateurs écrivent</label>
                </ActionForm>
              ) : (
                <div className="chat-info-profile"><strong>{c.titre}</strong>{c.description && <span>{c.description}</span>}</div>
              )
            )}

            <ActionForm action={gererMembre} submitLabel={c.sourdine ? "Réactiver les notifications" : "Mettre en sourdine"} className="g-inline-action" submitClassName="g-link-btn">
              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="sourdine" /><input type="hidden" name="valeur" value={c.sourdine ? "0" : "1"} />
              <BellOff size={14} />
            </ActionForm>

            {groupe && (
              <section>
                <h3>{membres.length} membres</h3>
                <ul className="chat-info-members">
                  {membres.map((m) => {
                    const p = parId.get(m.id);
                    return (
                      <li key={m.id}>
                        <Avatar p={p} />
                        <span><strong>{m.id === moi ? "Vous" : nomPersonne(p)}</strong><small>{p?.filiere ?? p?.service ?? roleLabel(p?.role ?? "")}</small></span>
                        {m.role === "admin" && <span className="g-status is-ok"><Crown size={11} /> Admin</span>}
                        {admin && m.id !== moi && (
                          <span className="chat-info-acts">
                            <ActionForm action={gererMembre} submitLabel={m.role === "admin" ? "Retirer admin" : "Nommer admin"} className="g-inline-action" submitClassName="g-link-btn">
                              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="membre" value={m.id} /><input type="hidden" name="action" value={m.role === "admin" ? "membre" : "admin"} />
                            </ActionForm>
                            <ActionForm action={gererMembre} submitLabel="Retirer" className="g-inline-action" submitClassName="g-link-btn g-danger">
                              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="membre" value={m.id} /><input type="hidden" name="action" value="retirer" />
                              <UserMinus size={13} />
                            </ActionForm>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {admin && ajoutables.length > 0 && (
                  <details className="g-details">
                    <summary>+ Ajouter des membres</summary>
                    <ActionForm action={ajouterMembres} submitLabel="Ajouter" className="g-form" submitClassName="btn-hero-primary btn-sm">
                      <input type="hidden" name="id" value={c.id} />
                      <select name="membres" multiple size={8} className="g-input">
                        {ajoutables.map((p) => <option key={p.id} value={p.id}>{nomPersonne(p)} — {p.filiere ?? roleLabel(p.role)}</option>)}
                      </select>
                    </ActionForm>
                  </details>
                )}
              </section>
            )}

            <div className="chat-info-danger">
              {groupe && (
                <ActionForm action={gererMembre} submitLabel="Quitter le groupe" className="g-inline-action" submitClassName="g-link-btn g-danger">
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="quitter" /><LogOut size={14} />
                </ActionForm>
              )}
              {(c.creePar === moi || props.estDg) && (
                <ActionForm action={supprimerConversation} submitLabel="Supprimer la discussion pour tous" className="g-inline-action" submitClassName="g-link-btn g-danger">
                  <input type="hidden" name="id" value={c.id} /><Trash2 size={14} />
                </ActionForm>
              )}
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
