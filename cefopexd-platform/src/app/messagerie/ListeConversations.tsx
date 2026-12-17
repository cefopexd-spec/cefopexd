"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BellOff, Headset, Megaphone, MessageSquarePlus, Phone, Search, Shield, Users, X } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { CATEGORIES_MEMBRES, categorieMembre, roleLabel } from "@/lib/roles";
import { creerConversation, groupeOfficiel, ouvrirAccueil } from "./actions";
import { nomPersonne, type ConversationResume, type Personne } from "./donnees";
import { useEnLigne } from "./Presence";

const FILTRES = [
  { key: "toutes", label: "Toutes" },
  { key: "non_lues", label: "Non lues" },
  { key: "groupes", label: "Groupes" },
  { key: "directes", label: "Personnes" },
];

/* =============================================
   COLONNE DE GAUCHE : recherche, filtres, discussions, nouvelle discussion
   ============================================= */
export default function ListeConversations({
  conversations, personnes, actif, moi, gereGroupes, filieres, valide = true,
}: {
  valide?: boolean;
  conversations: ConversationResume[];
  personnes: Personne[];
  actif?: string;
  moi: string;
  gereGroupes: boolean;
  filieres: { id: string; nom: string }[];
}) {
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("toutes");
  const [nouveau, setNouveau] = useState<null | "direct" | "groupe">(null);
  const parId = useMemo(() => new Map(personnes.map((p) => [p.id, p])), [personnes]);
  const enLigneSet = useEnLigne();

  const liste = conversations.filter((c) =>
    (filtre === "toutes" || (filtre === "non_lues" && c.nonLus > 0) || (filtre === "groupes" && c.type === "groupe") || (filtre === "directes" && c.type === "direct")) &&
    (!q || c.titre.toLowerCase().includes(q.toLowerCase())));

  return (
    <aside className={`chat-list ${actif ? "has-active" : ""}`}>
      <nav className="chat-onglets" aria-label="Sections de CeFoPExD Chat">
        <Link href="/messagerie" className="is-active" aria-current="page">Discussions</Link>
        <Link href="/messagerie/appels"><Phone size={14} /> Appels</Link>
      </nav>
      <div className="chat-list-head">
        <div className="chat-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une discussion" aria-label="Rechercher" /></div>
        <div className="chat-new-btns">
          <button type="button" className="btn-hero-primary btn-sm" onClick={() => setNouveau("direct")}>+ Discussion</button>
          {valide && <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setNouveau("groupe")}><Users size={14} /> Groupe</button>}
        </div>
        <form action={ouvrirAccueil}>
          <button type="submit" className="chat-accueil-btn"><Headset size={16} /> Écrire au CeFoPExD <small>Accueil & secrétariat</small></button>
        </form>
        <div className="chat-filters">
          {FILTRES.map((f) => (
            <button key={f.key} type="button" className={filtre === f.key ? "is-active" : ""} onClick={() => setFiltre(f.key)}>{f.label}</button>
          ))}
        </div>
      </div>

      {nouveau && (
        <NouvelleDiscussion type={nouveau} personnes={personnes.filter((p) => p.id !== moi)} fermer={() => setNouveau(null)} gereGroupes={gereGroupes} filieres={filieres} />
      )}

      <nav className="chat-convs" aria-label="Conversations">
        {liste.length === 0 && <p className="g-empty" style={{ padding: 16 }}>{conversations.length ? "Aucune discussion ne correspond." : "Aucune discussion. Commencez-en une !"}</p>}
        {liste.map((c) => {
          const premier = parId.get(c.membres[0] ?? "");
          return (
            <Link key={c.id} href={`/messagerie/${c.id}`} className={`chat-conv ${c.id === actif ? "is-active" : ""}`}>
              <span className="chat-avatar-wrap">
                {c.type === "groupe" ? <span className="chat-avatar chat-avatar-ico">{c.annonce ? <Megaphone size={18} /> : c.categorie !== "libre" ? <Shield size={18} /> : <Users size={18} />}</span> : <Avatar p={premier} />}
                {c.type === "direct" && premier && enLigneSet.has(premier.id) && <i className="chat-online" aria-label="En ligne" />}
              </span>
              <span className="chat-conv-txt">
                <strong>{c.titre}</strong>
                <small>{c.dernier ?? (c.type === "groupe" ? `${c.membres.length + 1} membres` : "Nouvelle discussion")}</small>
              </span>
              <span className="chat-conv-meta">
                <small>{quand(c.dernierAt)}</small>
                <span className="chat-conv-icons">
                  {c.sourdine && <BellOff size={13} />}
                  {c.nonLus > 0 && <span className="chat-unread">{c.nonLus}</span>}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>
      {!nouveau && (
        <button type="button" className="chat-fab" onClick={() => setNouveau("direct")} aria-label="Nouvelle discussion"><MessageSquarePlus size={24} /></button>
      )}
    </aside>
  );
}

const quand = (d: string) => {
  const date = new Date(d);
  const auj = new Date();
  if (date.toDateString() === auj.toDateString()) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const hier = new Date(auj.getTime() - 86400000);
  if (date.toDateString() === hier.toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
};

/* Choix des personnes, classées par catégorie (fondateurs, administration, professeurs, étudiants…) */
function NouvelleDiscussion({ type, personnes, fermer, gereGroupes, filieres }: {
  type: "direct" | "groupe"; personnes: Personne[]; fermer: () => void; gereGroupes: boolean; filieres: { id: string; nom: string }[];
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const filtrees = personnes.filter((p) =>
    (!cat || categorieMembre(p.role).key === cat) &&
    (!q || `${nomPersonne(p)} ${p.pseudo} ${p.filiere ?? ""} ${p.service ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const groupes = CATEGORIES_MEMBRES.map((c) => ({ ...c, membres: filtrees.filter((p) => categorieMembre(p.role).key === c.key) })).filter((g) => g.membres.length);

  return (
    <div className="chat-new-panel">
      <header>
        <strong>{type === "groupe" ? "Nouveau groupe" : "Nouvelle discussion"}</strong>
        <button type="button" onClick={fermer} aria-label="Fermer"><X size={18} /></button>
      </header>
      <ActionForm action={creerConversation} submitLabel={type === "groupe" ? "Créer le groupe" : "Ouvrir la discussion"} className="g-form" submitClassName="btn-hero-primary btn-sm">
        {type === "groupe" && (
          <>
            <label className="field"><span>Nom du groupe</span><input name="titre" required placeholder="Ex. : Promotion Informatique 2027" maxLength={80} /></label>
            <label className="field"><span>Description (facultatif)</span><input name="description" maxLength={300} /></label>
            <label className="g-check"><input type="checkbox" name="annonce" /> Groupe d&#39;annonces : seuls les administrateurs écrivent</label>
          </>
        )}
        <div className="chat-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, filière, service…" /></div>
        <div className="chat-filters">
          <button type="button" className={!cat ? "is-active" : ""} onClick={() => setCat("")}>Tous</button>
          {CATEGORIES_MEMBRES.filter((c) => personnes.some((p) => categorieMembre(p.role).key === c.key)).map((c) => (
            <button key={c.key} type="button" className={cat === c.key ? "is-active" : ""} onClick={() => setCat(c.key)}>{c.label.split(" ")[0]}</button>
          ))}
        </div>
        <div className="chat-contacts">
          {groupes.length === 0 && <p className="g-empty">Aucun membre trouvé.</p>}
          {groupes.map((g) => (
            <div key={g.key}>
              <h4 className="chat-contacts-cat">{g.label}</h4>
              {g.membres.map((p) => (
                <label key={p.id}>
                  <input type={type === "groupe" ? "checkbox" : "radio"} name="membres" value={p.id} />
                  <Avatar p={p} />
                  <span><strong>{nomPersonne(p)}</strong><small>{p.filiere ?? p.service ?? roleLabel(p.role)}</small></span>
                </label>
              ))}
            </div>
          ))}
        </div>
      </ActionForm>

      {type === "groupe" && gereGroupes && (
        <details className="g-details chat-official">
          <summary>Groupes officiels (membres ajoutés automatiquement)</summary>
          <ActionForm action={groupeOfficiel} submitLabel="Créer / mettre à jour le groupe" className="g-form" submitClassName="btn-hero-ghost btn-sm">
            <select name="categorie" className="g-input" defaultValue="filiere">
              <option value="filiere">Filière (apprenants + professeurs)</option>
              <option value="personnel">Tout le personnel</option>
              <option value="administration">Administration &amp; direction</option>
              <option value="fondateurs">Fondateurs &amp; direction</option>
              <option value="professeurs">Corps enseignant</option>
              <option value="apprenants">Tous les apprenants (annonces)</option>
              <option value="tous">Toute la communauté (annonces)</option>
            </select>
            <select name="filiere_id" className="g-input">
              <option value="">— filière (si « Filière ») —</option>
              {filieres.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

export function Avatar({ p, taille }: { p?: Pick<Personne, "photo" | "prenom" | "pseudo"> | null; taille?: number }) {
  const style = taille ? { width: taille, height: taille } : undefined;
  if (p?.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.photo} alt="" className="chat-avatar" referrerPolicy="no-referrer" style={style} />;
  }
  return <span className="chat-avatar chat-avatar-ico" style={style}>{(p?.prenom || p?.pseudo || "?").charAt(0).toUpperCase()}</span>;
}
