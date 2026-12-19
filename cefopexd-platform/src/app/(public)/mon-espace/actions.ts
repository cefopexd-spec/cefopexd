"use server";

import { revalidatePath } from "next/cache";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { notifierParEmail } from "@/lib/email";
import { lireFichiers, versDocuments } from "@/lib/fichiers";
import type { EtatFormulaire } from "../mon-compte/actions";

const texte = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* Parent : rattacher son enfant (matricule + date de naissance vérifiés par la base) */
export async function lierEnfant(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Votre session a expiré. Reconnectez-vous." };
  const matricule = texte(fd, "matricule");
  const naissance = texte(fd, "date_naissance");
  if (!matricule || !naissance) return { erreur: "Indiquez le matricule et la date de naissance de l'enfant." };
  const { data, error } = await supabase.rpc("lier_enfant", {
    p_matricule: matricule,
    p_date_naissance: naissance,
    p_lien: texte(fd, "lien") || null,
  });
  if (error) return { erreur: error.message };
  if (data === "introuvable") {
    return { erreur: "Aucun apprenant ne correspond à ce matricule et cette date de naissance. Vérifiez auprès du secrétariat." };
  }
  revalidatePath("/mon-espace");
  return { ok: `${data} est maintenant rattaché(e) à votre compte.` };
}

export async function marquerNotificationsLues() {
  const { supabase, user } = await getSession();
  if (!user) return;
  await supabase.from("notifications").update({ lu: true }).eq("destinataire_id", user.id).eq("lu", false);
  revalidatePath("/mon-espace");
  revalidatePath("/gestion", "layout");
}

/* Apprenant ou parent : écrire au secrétariat, à l'administration ou au DG */
export async function envoyerMessageFamille(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Votre compte doit être validé pour envoyer des messages." };
  const cible = texte(fd, "cible_role");
  if (!["secretaire", "admin", "dg"].includes(cible)) return { erreur: "Destinataire invalide." };
  const sujet = texte(fd, "sujet");
  const contenu = texte(fd, "contenu");
  if (!sujet || !contenu) return { erreur: "Indiquez un sujet et un message." };
  const { error } = await supabase.from("messages").insert({ expediteur_id: user.id, cible_role: cible, sujet, contenu });
  if (error) return { erreur: error.message };
  // Copie par e-mail au centre ; « Répondre » renvoie directement vers l'expéditeur
  await notifierParEmail([cible], `${sujet} — ${nomComplet(profil)}`, `Message de ${nomComplet(profil)} (${user.email}) :

${contenu}`, "/gestion/messages", user.email ?? undefined);
  revalidatePath("/mon-espace/messages");
  return { ok: "Message envoyé." };
}

/* Parent ou apprenant : demande de permission, d'absence ou de retard (traitée par le secrétariat) */
export async function deposerDemande(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Votre compte doit être validé pour envoyer une demande." };
  const type = texte(fd, "type");
  const motif = texte(fd, "motif");
  const debut = texte(fd, "date_debut");
  if (!["permission", "absence", "retard", "conge", "mission", "autre"].includes(type)) return { erreur: "Choisissez le type de demande." };
  if (!debut || !motif) return { erreur: "Indiquez la date et le motif." };
  const fin = texte(fd, "date_fin");
  if (fin && fin < debut) return { erreur: "La date de fin doit être après la date de début." };
  const { data: demande, error } = await supabase.from("demandes").insert({
    demandeur_id: user.id,
    apprenant_id: texte(fd, "apprenant_id") || null,
    type,
    date_debut: debut,
    date_fin: fin || null,
    heure: texte(fd, "heure") || null,
    motif,
  }).select("id, circuit").single();
  if (error) return { erreur: error.message };
  // Justificatif joint (certificat, convocation…) : rangé avec la demande
  const justificatifs = lireFichiers(fd.entries(), user.id).filter((f) => f.categorie === "justificatif");
  if (justificatifs.length) {
    const { error: errDoc } = await supabase.from("documents").insert(versDocuments(justificatifs, { demande_id: demande.id }));
    if (errDoc) return { erreur: `Demande envoyée, mais le justificatif n'a pas pu être joint : ${errDoc.message}` };
  }
  revalidatePath("/mon-espace");
  revalidatePath("/pointage");
  const valideur = demande.circuit === "pedagogique" ? "au Directeur des études" : demande.circuit === "rh" ? "au responsable des ressources humaines" : "au Directeur Général";
  return { ok: `Demande envoyée ${valideur} pour validation. Vous serez notifié(e) de la réponse.` };
}
