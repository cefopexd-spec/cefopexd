"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { PUBLICS_LIVE, ROLES_PERSONNEL } from "@/lib/roles";
import { emailsDesProfils, emailsDesPublics, envoyerEmail } from "@/lib/email";
import { texteDuree, texteRepetition } from "@/lib/recurrence";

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
    duree_min: Math.min(1440, Math.max(5, Number(t(fd, "duree_min") || 60))),
    theme: t(fd, "theme") || null,
    lieu: t(fd, "lieu") || null,
    jours_semaine: coche(fd, "repeter") ? fd.getAll("jours").map(Number).filter((n) => n >= 1 && n <= 7) : [],
    repetition_fin: coche(fd, "repeter") ? t(fd, "repetition_fin") || null : null,
    invites_coordonnees: coche(fd, "invites_coordonnees"),
    protege: coche(fd, "protege"),
    diffuser_tv: coche(fd, "diffuser_tv") && acces === "public",
    publics: [...new Set(fd.getAll("publics").map(String))].filter((v) => PUBLICS_LIVE.some((x) => x.value === v)),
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
    ...(t(fd, "cours_id") ? { cours_id: t(fd, "cours_id") } : {}),
  };
  if (champs.titre.length < 2) return { erreur: "Donnez un titre à la session." };
  if (!debut || Number.isNaN(Date.parse(debut))) return { erreur: "Choisissez la date et l'heure." };
  if (acces === "filiere" && !champs.filiere_id) return { erreur: "Choisissez la filière concernée." };
  if (acces === "selection" && !champs.publics.length) return { erreur: "Cochez au moins un public (apprenants, professeurs, personnel ou administration)." };
  if (coche(fd, "repeter")) {
    if (!champs.jours_semaine.length) return { erreur: "Choisissez au moins un jour de répétition." };
    if (!champs.repetition_fin || champs.repetition_fin < debut.slice(0, 10)) return { erreur: "Choisissez la date de fin de la répétition (après le début)." };
  }
  const motDePasse = t(fd, "mot_de_passe");
  if (champs.protege && !id && motDePasse.length < 4) return { erreur: "Le mot de passe de la réunion doit faire au moins 4 caractères." };
  if (motDePasse && (motDePasse.length < 4 || motDePasse.length > 40)) return { erreur: "Le mot de passe doit faire entre 4 et 40 caractères." };
  const externes = [...new Set(t(fd, "emails_externes").split(/[\s,;]+/).map((e) => e.toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].slice(0, 200);

  const { data, error } = id
    ? await supabase.from("sessions_live").update(champs).eq("id", id).select("id").single()
    : await supabase.from("sessions_live").insert({ ...champs, animateur_id: champs.animateur_id ?? user.id }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Enregistrement impossible." };

  // Mot de passe de la réunion (table réservée aux animateurs)
  if (champs.protege && motDePasse) {
    const { error: e3 } = await supabase.from("session_secrets").upsert({ session_id: data.id, mot_de_passe: motDePasse });
    if (e3) return { erreur: e3.message };
  } else if (!champs.protege) {
    await supabase.from("session_secrets").delete().eq("session_id", data.id);
  }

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

  // E-mail aux invités, co-animateurs et personnes extérieures
  const { data: cree } = await supabase.from("sessions_live").select("code").eq("id", data.id).single();
  const mails = [
    ...(lignes.length ? await emailsDesProfils(lignes.map((l) => l.profil_id)) : []),
    ...(coche(fd, "email_publics") ? await emailsDesPublics(champs.publics) : []),
    ...externes,
  ].filter((m) => m && m.toLowerCase() !== (user.email ?? "").toLowerCase());
  if (mails.length) {
    const quand = new Date(debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" });
    const rep = texteRepetition(champs);
    await envoyerEmail([...new Set(mails)], `Invitation CeFoPExD Visio : ${champs.titre}`,
      [
        `${nomComplet(profil)} vous invite à « ${champs.titre} » sur CeFoPExD Visio, la visioconférence du CeFoPExD.`,
        champs.theme ? `Thème : ${champs.theme}` : "",
        `Date : le ${quand} (heure de Lomé, GMT)${rep ? `, puis ${rep}` : ""}.`,
        `Durée : ${texteDuree(champs.duree_min)}.`,
        champs.lieu ? `Lieu : ${champs.lieu}` : "",
        cree?.code ? `Code de la réunion : ${cree.code}` : "",
        champs.protege ? "Un mot de passe vous sera communiqué par l'organisateur." : "",
        acces === "public" ? "Aucun compte n'est nécessaire : indiquez simplement votre nom et vos coordonnées à l'entrée." : "Connectez-vous à votre compte CeFoPExD pour entrer.",
      ].filter(Boolean).join("\n"),
      `/visio/rejoindre?code=${cree?.code ?? ""}`);
  }
  revalidatePath("/classe");
  revalidatePath("/visio");
  if (champs.cours_id) revalidatePath(`/classe/cours/${champs.cours_id}`);
  redirect(id ? `/classe/${data.id}?ok=1` : `/visio/prete/${data.id}`);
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
