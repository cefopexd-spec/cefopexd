"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";
import { emailsDesProfils, envoyerEmail } from "@/lib/email";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const coche = (fd: FormData, k: string) => fd.get(k) === "on";

/* =============================================
   PROGRAMMER OU MODIFIER UNE SESSION (cours, réunion, événement)
   ============================================= */
export async function programmerSession(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!user || !role || !ROLES_PERSONNEL.includes(role)) return { erreur: "Seul le personnel programme des sessions." };

  const id = t(fd, "id");
  const debut = t(fd, "debut");
  const acces = t(fd, "acces");
  const champs = {
    titre: t(fd, "titre"),
    description: t(fd, "description") || null,
    type: t(fd, "type") || "cours",
    acces,
    filiere_id: t(fd, "filiere_id") || null,
    matiere_id: t(fd, "matiere_id") || null,
    debut,
    duree_min: Number(t(fd, "duree_min") || 60),
    fuseau: t(fd, "fuseau") || null,
    cle_requise: coche(fd, "cle_requise"),
    salle_attente: coche(fd, "salle_attente"),
    micro_coupe_entree: coche(fd, "micro_coupe_entree"),
    camera_coupee_entree: coche(fd, "camera_coupee_entree"),
    participants_parlent: !coche(fd, "mode_conference"),
    chat_actif: coche(fd, "chat_actif"),
    partage_ecran: coche(fd, "ecran_tous") ? "tous" : "animateurs",
    enregistrement_auto: coche(fd, "enregistrement_auto"),
    ...(t(fd, "animateur_id") && ["dg", "admin", "pedagogique"].includes(role) ? { animateur_id: t(fd, "animateur_id") } : {}),
  };
  if (champs.titre.length < 2) return { erreur: "Donnez un titre à la session." };
  if (!debut || Number.isNaN(Date.parse(debut))) return { erreur: "Choisissez la date et l'heure." };
  if (acces === "filiere" && !champs.filiere_id) return { erreur: "Choisissez la filière concernée." };

  const { data, error } = id
    ? await supabase.from("sessions_live").update(champs).eq("id", id).select("id").single()
    : await supabase.from("sessions_live").insert({ ...champs, animateur_id: champs.animateur_id ?? user.id }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Enregistrement impossible." };

  // Co-animateurs et invités
  const coanim = fd.getAll("coanimateurs").map(String).filter(Boolean);
  const invites = fd.getAll("invites").map(String).filter(Boolean);
  if (id) await supabase.from("session_participants").delete().eq("session_id", data.id);
  const lignes = [
    ...coanim.map((p) => ({ session_id: data.id, profil_id: p, role: "coanimateur" })),
    ...invites.filter((p) => !coanim.includes(p)).map((p) => ({ session_id: data.id, profil_id: p, role: "invite" })),
  ];
  if (lignes.length) {
    const { error: e2 } = await supabase.from("session_participants").insert(lignes);
    if (e2) return { erreur: e2.message };
  }

  // E-mail aux invités et co-animateurs
  if (lignes.length) {
    const mails = await emailsDesProfils(lignes.map((l) => l.profil_id));
    const quand = new Date(debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" });
    await envoyerEmail(mails, `Invitation : ${champs.titre}`,
      `${nomComplet(profil)} vous invite à « ${champs.titre} », le ${quand} (heure de Lomé).\nRejoignez la session depuis la classe virtuelle du CeFoPExD.`,
      `/classe/${data.id}`);
  }
  revalidatePath("/classe");
  redirect(`/classe/${data.id}?ok=1`);
}

export async function changerStatutSession(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase } = await getSession();
  const id = t(fd, "id");
  const statut = t(fd, "statut");
  if (statut === "supprimer") {
    const { error } = await supabase.from("sessions_live").delete().eq("id", id);
    if (error) return { erreur: error.message };
    revalidatePath("/classe");
    redirect("/classe");
  }
  if (!["programmee", "annulee", "terminee"].includes(statut)) return { erreur: "Statut invalide." };
  const { error } = await supabase.from("sessions_live").update({ statut, ...(statut === "programmee" ? { exclus: [] } : {}) }).eq("id", id);
  if (error) return { erreur: error.message };
  revalidatePath(`/classe/${id}`);
  return { ok: statut === "annulee" ? "Session annulée : les participants sont prévenus." : "Session mise à jour." };
}

/* =============================================
   CLÉ D'ACCÈS À UNE FORMATION EN LIGNE
   ============================================= */
export async function activerCle(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Connectez-vous pour activer votre clé." };
  const { data, error } = await supabase.rpc("utiliser_cle", { p_code: t(fd, "code") });
  if (error) return { erreur: error.message.replace(/^.*?ERROR:\s*/, "") };
  revalidatePath("/classe");
  const r = data as { portee: string; session_id: string | null };
  return { ok: `Clé activée : vous avez accès à ${r.portee}.` };
}

/* =============================================
   SUPPORTS DE COURS (après l'envoi du fichier vers R2 / Supabase)
   ============================================= */
export async function enregistrerSupport(session: string, f: { cle: string; stockage: string; nom: string; taille: number; mime: string }): Promise<Etat> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Connectez-vous." };
  if (!f.cle.startsWith(`session/${session}/${user.id}/`)) return { erreur: "Fichier invalide." };
  const { error } = await supabase.from("session_supports").insert({
    session_id: session, auteur_id: user.id, nom: f.nom, cle: f.cle, stockage: f.stockage, taille: f.taille, type_mime: f.mime,
  });
  if (error) return { erreur: error.message };
  revalidatePath(`/classe/${session}`);
  return { ok: "Support ajouté." };
}

export async function supprimerSupport(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase } = await getSession();
  const { error } = await supabase.from("session_supports").delete().eq("id", t(fd, "id"));
  if (error) return { erreur: error.message };
  revalidatePath(`/classe/${t(fd, "session")}`);
  return { ok: "Support retiré." };
}

/* =============================================
   DIRECT DEPUIS UN GROUPE DE DISCUSSION
   ============================================= */
export async function lancerDirect(conversationId: string, titre: string): Promise<{ id?: string; erreur?: string }> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Compte non validé." };
  const { data, error } = await supabase.from("sessions_live").insert({
    titre: `Direct — ${titre}`.slice(0, 160),
    type: "direct", acces: "groupe", conversation_id: conversationId, animateur_id: user.id,
    debut: new Date().toISOString(), duree_min: 120, micro_coupe_entree: true, partage_ecran: "animateurs",
  }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Direct impossible." };
  await supabase.from("chat_messages").insert({
    conversation_id: conversationId, auteur_id: user.id, type: "direct",
    contenu: `${nomComplet(profil)} a lancé un direct. Rejoignez-le !`, lien: `/classe/${data.id}/salle`,
  });
  return { id: data.id };
}
