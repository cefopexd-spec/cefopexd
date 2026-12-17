import { notFound } from "next/navigation";
import { requireProfil, roleActif } from "@/lib/session";
import { categorieMembre, roleLabel } from "@/lib/roles";
import { chargerMessagerie, nomPersonne } from "../donnees";
import ListeConversations from "../ListeConversations";
import Discussion from "../Discussion";
import type { Message } from "../Chat";
import { COLONNES_MESSAGE } from "../colonnes";

type Props = { params: Promise<{ id: string }> };

/* Une discussion : liste à gauche (ordinateur), fil de messages en direct */
export default async function ConversationPage({ params }: Props) {
  const { id } = await params;
  const { supabase, user, profil } = await requireProfil(`/messagerie/${id}`);
  const role = roleActif(profil);
  const [{ personnes, parId, conversations }, { data: messages }, { data: conv }, { data: membres }, { data: filieres }] = await Promise.all([
    chargerMessagerie(supabase, user.id),
    supabase.from("chat_messages").select(COLONNES_MESSAGE).eq("conversation_id", id).order("created_at", { ascending: false }).limit(300),
    supabase.from("conversations").select("id, titre, type, description, annonce, categorie, cree_par").eq("id", id).maybeSingle(),
    supabase.from("conversation_membres").select("profil_id, role, dernier_lu_at").eq("conversation_id", id),
    supabase.from("filieres").select("id, nom").order("nom"),
  ]);
  const resume = conversations.find((c) => c.id === id);
  if (!resume || !conv) notFound();

  const auteurs = Object.fromEntries(personnes.map((p) => [p.id, { nom: nomPersonne(p), photo: p.photo }]));
  const autre = parId.get(resume.membres[0] ?? "");
  const sousTitre = conv.type === "groupe"
    ? `${resume.membres.length + 1} membres${conv.annonce ? " · annonces" : ""}`
    : autre ? `${categorieMembre(autre.role).label.split(" ")[0]} · ${autre.filiere ?? autre.service ?? roleLabel(autre.role)}` : "";
  const lus = Object.fromEntries((membres ?? []).map((m) => [m.profil_id, m.dernier_lu_at as string]));

  return (
    <div className="chat-main has-thread">
      <ListeConversations
        conversations={conversations} personnes={personnes} actif={id} moi={user.id}
        gereGroupes={!!role && ["dg", "admin", "secretaire", "pedagogique"].includes(role)} filieres={filieres ?? []} valide={profil.statut === "valide"}
      />
      <Discussion
        conversation={{ id, titre: resume.titre, type: conv.type, description: conv.description, annonce: !!conv.annonce, categorie: conv.categorie, creePar: conv.cree_par, sourdine: resume.sourdine }}
        moi={user.id}
        monRole={resume.monRole}
        sousTitre={sousTitre}
        messages={((messages ?? []) as Message[]).reverse()}
        auteurs={auteurs}
        lus={lus}
        membres={(membres ?? []).map((m) => ({ id: m.profil_id, role: m.role as string }))}
        personnes={personnes}
        estDg={role === "dg"}
      />
    </div>
  );
}
