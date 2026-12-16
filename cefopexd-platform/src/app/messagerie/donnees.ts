import type { SupabaseClient } from "@supabase/supabase-js";
import { urlsPhotos } from "@/lib/fichiers";

/* =============================================
   DONNÉES DE LA MESSAGERIE : conversations de l'utilisateur,
   dernier message, non lus, annuaire de tous les membres avec photos
   ============================================= */
export type Personne = {
  id: string; pseudo: string; prenom: string | null; nom: string | null; role: string; photo: string | null;
  filiere: string | null; service: string | null;
};
export type ConversationResume = {
  id: string; titre: string; type: string; categorie: string; annonce: boolean; description: string | null;
  dernier: string | null; dernierAt: string; nonLus: number; membres: string[]; sourdine: boolean; monRole: string;
};

export const nomPersonne = (p?: Pick<Personne, "prenom" | "nom" | "pseudo"> | null) =>
  p ? [p.prenom, p.nom].filter(Boolean).join(" ") || p.pseudo : "Utilisateur";

const APERCU: Record<string, string> = {
  image: "📷 Photo", video: "🎬 Vidéo", audio: "🎤 Message vocal", fichier: "📎 Document", appel: "📞 Appel", direct: "🔴 Direct",
};

export async function chargerMessagerie(supabase: SupabaseClient, userId: string) {
  const [{ data: annuaire }, { data: liens }] = await Promise.all([
    supabase.rpc("annuaire"),
    supabase.from("conversation_membres").select("conversation_id, dernier_lu_at, sourdine, role").eq("profil_id", userId),
  ]);
  const brut = (annuaire ?? []) as (Omit<Personne, "photo"> & { photo_path: string | null; photo_url: string | null })[];
  const photos = await urlsPhotos(supabase, brut.map((p) => p.photo_path));
  const personnes: Personne[] = brut.map((p) => ({
    id: p.id, pseudo: p.pseudo, prenom: p.prenom, nom: p.nom, role: p.role, filiere: p.filiere, service: p.service,
    photo: (p.photo_path && photos.get(p.photo_path)) || p.photo_url,
  }));
  const parId = new Map(personnes.map((p) => [p.id, p]));

  const ids = (liens ?? []).map((l) => l.conversation_id);
  const lien = new Map((liens ?? []).map((l) => [l.conversation_id, l]));
  if (!ids.length) return { personnes, parId, conversations: [] as ConversationResume[] };

  const [{ data: convs }, { data: membres }, { data: recents }] = await Promise.all([
    supabase.from("conversations").select("id, titre, type, categorie, annonce, description, dernier_message_at").in("id", ids).order("dernier_message_at", { ascending: false }),
    supabase.from("conversation_membres").select("conversation_id, profil_id").in("conversation_id", ids),
    supabase.from("chat_messages").select("conversation_id, auteur_id, contenu, type, supprime, created_at").in("conversation_id", ids).order("created_at", { ascending: false }).limit(800),
  ]);

  const conversations: ConversationResume[] = (convs ?? []).map((c) => {
    const autres = (membres ?? []).filter((m) => m.conversation_id === c.id && m.profil_id !== userId).map((m) => m.profil_id);
    const msgs = (recents ?? []).filter((m) => m.conversation_id === c.id);
    const l = lien.get(c.id);
    const lu = (l?.dernier_lu_at as string) ?? "";
    const d = msgs[0];
    const auteur = d && c.type === "groupe" && d.auteur_id !== userId ? `${parId.get(d.auteur_id)?.prenom ?? "Membre"} : ` : d?.auteur_id === userId ? "Vous : " : "";
    return {
      id: c.id,
      type: c.type,
      categorie: c.categorie ?? "libre",
      annonce: !!c.annonce,
      description: c.description,
      titre: c.titre || autres.map((a) => nomPersonne(parId.get(a))).join(", ") || "Conversation",
      dernier: d ? (d.supprime ? "🚫 Message supprimé" : auteur + (d.contenu || APERCU[d.type] || "")) : null,
      dernierAt: c.dernier_message_at,
      nonLus: msgs.filter((m) => m.auteur_id !== userId && m.created_at > lu).length,
      membres: autres,
      sourdine: !!l?.sourdine,
      monRole: (l?.role as string) ?? "membre",
    };
  });
  return { personnes, parId, conversations };
}
