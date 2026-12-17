"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, nomComplet, type ProfilDb } from "@/lib/session";

/* Toute personne ayant un compte complété (validé ou en attente) peut discuter */
const peutDiscuter = (p: ProfilDb | null) => !!p && p.profil_complet && p.statut !== "refuse";

export type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* =============================================
   NOUVELLE DISCUSSION OU NOUVEAU GROUPE
   Tout membre validé peut écrire à n'importe quel membre et créer des groupes.
   Une discussion directe existante est réutilisée.
   ============================================= */
export async function creerConversation(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  if (!user || !peutDiscuter(profil)) return { erreur: "Complétez votre profil pour utiliser la messagerie." };
  if (profil!.statut !== "valide" && (fd.getAll("membres").length > 1 || t(fd, "titre"))) {
    return { erreur: "Les groupes sont réservés aux comptes validés. Vous pouvez écrire directement à une personne ou à l'accueil du centre." };
  }

  const membres = [...new Set(fd.getAll("membres").map(String).filter((m) => m && m !== user.id))];
  const titre = t(fd, "titre");
  if (!membres.length) return { erreur: "Choisissez au moins une personne." };
  const groupe = membres.length > 1 || !!titre;

  if (!groupe) {
    const { data: miennes } = await supabase.from("conversation_membres").select("conversation_id, conversations!inner(type)").eq("profil_id", user.id).eq("conversations.type", "direct");
    const ids = (miennes ?? []).map((m) => m.conversation_id);
    if (ids.length) {
      const { data: commune } = await supabase.from("conversation_membres").select("conversation_id").in("conversation_id", ids).eq("profil_id", membres[0]).limit(1).maybeSingle();
      if (commune) redirect(`/messagerie/${commune.conversation_id}`);
    }
  }

  const { data: conv, error } = await supabase
    .from("conversations")
    .insert({
      cree_par: user.id, type: groupe ? "groupe" : "direct",
      titre: groupe ? titre || "Nouveau groupe" : null,
      description: groupe ? t(fd, "description") || null : null,
      annonce: groupe && fd.get("annonce") === "on",
    })
    .select("id")
    .single();
  if (error || !conv) return { erreur: error?.message ?? "Création impossible." };
  const { error: errM } = await supabase.from("conversation_membres").insert([
    { conversation_id: conv.id, profil_id: user.id, role: "admin" },
    ...membres.map((profil_id) => ({ conversation_id: conv.id, profil_id, role: "membre" })),
  ]);
  if (errM) return { erreur: errM.message };
  if (groupe) {
    await supabase.from("chat_messages").insert({ conversation_id: conv.id, auteur_id: user.id, type: "systeme", contenu: `${nomComplet(profil)} a créé le groupe « ${titre || "Nouveau groupe"} »` });
  }
  redirect(`/messagerie/${conv.id}`);
}

/* Groupes officiels : filière, personnel, administration, fondateurs… (membres mis à jour automatiquement) */
export async function groupeOfficiel(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("synchroniser_groupe", { p_categorie: t(fd, "categorie"), p_filiere: t(fd, "filiere_id") || null });
  if (error) return { erreur: error.message.replace(/^.*?ERROR:\s*/, "") };
  redirect(`/messagerie/${data}`);
}

/* =============================================
   GESTION D'UN GROUPE (administrateurs du groupe)
   ============================================= */
export async function majGroupe(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase } = await getSession();
  const id = t(fd, "id");
  const { error } = await supabase.from("conversations").update({
    titre: t(fd, "titre") || "Groupe", description: t(fd, "description") || null, annonce: fd.get("annonce") === "on",
  }).eq("id", id);
  if (error) return { erreur: error.message };
  revalidatePath(`/messagerie/${id}`);
  return { ok: "Groupe mis à jour." };
}

export async function ajouterMembres(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  const id = t(fd, "id");
  const membres = fd.getAll("membres").map(String).filter(Boolean);
  if (!membres.length) return { erreur: "Choisissez au moins une personne." };
  const { error } = await supabase.from("conversation_membres").upsert(membres.map((p) => ({ conversation_id: id, profil_id: p })), { onConflict: "conversation_id,profil_id", ignoreDuplicates: true });
  if (error) return { erreur: error.message };
  await supabase.from("chat_messages").insert({ conversation_id: id, auteur_id: user!.id, type: "systeme", contenu: `${nomComplet(profil)} a ajouté ${membres.length} membre(s)` });
  revalidatePath(`/messagerie/${id}`);
  return { ok: "Membres ajoutés." };
}

export async function gererMembre(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user } = await getSession();
  const id = t(fd, "id");
  const membre = t(fd, "membre");
  const action = t(fd, "action");
  if (action === "retirer" || action === "quitter") {
    const cible = action === "quitter" ? user!.id : membre;
    const { error } = await supabase.from("conversation_membres").delete().eq("conversation_id", id).eq("profil_id", cible);
    if (error) return { erreur: error.message };
    if (action === "quitter") redirect("/messagerie");
  } else if (action === "admin" || action === "membre") {
    const { error } = await supabase.from("conversation_membres").update({ role: action }).eq("conversation_id", id).eq("profil_id", membre);
    if (error) return { erreur: error.message };
  } else if (action === "sourdine") {
    const { error } = await supabase.from("conversation_membres").update({ sourdine: fd.get("valeur") === "1" }).eq("conversation_id", id).eq("profil_id", user!.id);
    if (error) return { erreur: error.message };
  }
  revalidatePath(`/messagerie/${id}`);
  return { ok: "C'est fait." };
}

export async function supprimerConversation(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase } = await getSession();
  const { error } = await supabase.from("conversations").delete().eq("id", t(fd, "id"));
  if (error) return { erreur: error.message };
  redirect("/messagerie");
}

/* =============================================
   APPELS AUDIO / VIDÉO
   ============================================= */
export async function lancerAppel(conversationId: string, type: "audio" | "video"): Promise<{ id?: string; erreur?: string }> {
  const { supabase, user, profil } = await getSession();
  if (!user || !peutDiscuter(profil)) return { erreur: "Complétez votre profil pour passer un appel." };
  // Un appel encore en sonnerie ou en cours dans la discussion ? On le rejoint.
  const { data: actif } = await supabase.from("appels").select("id").eq("conversation_id", conversationId).in("statut", ["sonnerie", "en_cours"])
    .gte("debut", new Date(Date.now() - 4 * 3600 * 1000).toISOString()).limit(1).maybeSingle();
  if (actif) return { id: actif.id };
  const { data, error } = await supabase.from("appels").insert({ conversation_id: conversationId, type, lance_par: user.id }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Appel impossible." };
  return { id: data.id };
}

/* « Écrire au CeFoPExD » : discussion avec l'accueil (secrétariat, administration) */
export async function ouvrirAccueil(): Promise<void> {
  const { supabase, user, profil } = await getSession();
  if (!user) redirect("/connexion?next=/messagerie");
  if (!peutDiscuter(profil)) redirect("/rejoindre?next=/messagerie");
  const { data, error } = await supabase.rpc("contacter_centre", { p_message: null });
  if (error || !data) redirect("/messagerie?erreur=accueil");
  revalidatePath("/messagerie");
  redirect(`/messagerie/${data}`);
}

/* Rappeler depuis l'historique des appels de CeFoPExD Chat */
export async function rappeler(fd: FormData): Promise<void> {
  const conversation = String(fd.get("conversation") ?? "");
  const type = fd.get("type") === "video" ? "video" : "audio";
  const r = await lancerAppel(conversation, type);
  if (!r.id) redirect(`/messagerie/${conversation}`);
  redirect(`/messagerie/appel/${r.id}?type=${type}`);
}
