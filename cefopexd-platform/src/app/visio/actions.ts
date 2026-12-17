"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emailsDesPublics, envoyerEmail } from "@/lib/email";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { PUBLICS_LIVE, ROLES_PERSONNEL } from "@/lib/roles";
import { texteDuree } from "@/lib/recurrence";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* =============================================
   CEFOPEXD LIVE — réunion instantanée (personnel)
   ============================================= */
export async function nouvelleReunion(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!user || !role || !ROLES_PERSONNEL.includes(role)) return { erreur: "Seul le personnel du centre ouvre une réunion. Demandez un code à l'organisateur." };
  const acces = ["membres", "personnel", "public"].includes(t(fd, "acces")) ? t(fd, "acces") : "membres";
  const titre = t(fd, "titre") || `Réunion de ${nomComplet(profil) || profil?.pseudo || "CeFoPExD"}`;
  const type = ["reunion", "evenement", "direct", "cours"].includes(t(fd, "type")) ? t(fd, "type") : "reunion";
  const { data, error } = await supabase.from("sessions_live").insert({
    titre: titre.slice(0, 160),
    type,
    acces,
    animateur_id: user.id,
    debut: new Date().toISOString(),
    duree_min: Math.min(720, Math.max(15, Number(t(fd, "duree_min") || 60))),
    // Lien public : la salle d'attente protège la réunion
    salle_attente: acces === "public" || fd.get("salle_attente") === "on",
    micro_coupe_entree: fd.get("micro_coupe") === "on",
    camera_coupee_entree: false,
    participants_parlent: fd.get("mode_conference") !== "on",
    chat_actif: true,
    partage_ecran: fd.get("ecran_tous") === "on" ? "tous" : "animateurs",
  }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "La réunion n'a pas pu être créée." };
  redirect(`/visio/prete/${data.id}`);
}

/* Rejoindre avec un code (ou un lien collé) */
export async function rejoindreParCode(_: Etat, fd: FormData): Promise<Etat> {
  const code = t(fd, "code");
  if (code.replace(/[^a-zA-Z0-9]/g, "").length < 9) return { erreur: "Saisissez le code à 9 lettres reçu (exemple : kmb-rtx-quz) ou collez le lien d'invitation." };
  const { supabase } = await getSession();
  const { data: id } = await supabase.rpc("session_par_code", { p_code: code });
  if (!id) return { erreur: "Aucune réunion ne correspond à ce code. Vérifiez-le auprès de l'organisateur." };
  redirect(`/classe/${id}/salle`);
}

/* =============================================
   ENVOYER L'INVITATION (après la création de la réunion)
   - espaces du site : apprenants, professeurs, personnel, administration (notification)
   - e-mail : publics cochés et adresses saisies
   - CeFoPExD Chat : discussions et groupes choisis
   ============================================= */
export async function diffuserInvitation(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Connectez-vous avec un compte validé." };
  const id = t(fd, "id");
  const { data: s } = await supabase.from("sessions_live").select("id, titre, code, publics, debut, duree_min, acces").eq("id", id).maybeSingle();
  if (!s?.code) return { erreur: "Réunion introuvable." };
  const publics = fd.getAll("publics").map(String).filter((p) => PUBLICS_LIVE.some((x) => x.value === p));
  const conversations = fd.getAll("conversations").map(String).filter(Boolean).slice(0, 50);
  const externes = [...new Set(t(fd, "emails").split(/[\s,;]+/).map((e) => e.toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].slice(0, 200);
  if (!publics.length && !conversations.length && !externes.length) return { erreur: "Cochez au moins un espace, une discussion ou saisissez une adresse e-mail." };

  const lien = `/visio/rejoindre?code=${s.code}`;
  const quand = new Date(s.debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" });
  const texte = [
    `${nomComplet(profil)} vous invite à « ${s.titre} » sur CeFoPExD Visio.`,
    `Quand : ${quand} (heure de Lomé) · ${texteDuree(s.duree_min)}`,
    `Code de la réunion : ${s.code}`,
  ].join("\n");
  const bilan: string[] = [];

  // Espaces du site : la base prévient chaque personne concernée (notification avec le lien)
  if (publics.length) {
    const tous = [...new Set([...(s.publics as string[] ?? []), ...publics])];
    const { error } = await supabase.from("sessions_live").update({ publics: tous }).eq("id", s.id);
    if (error) return { erreur: error.message };
    bilan.push(`espaces prévenus : ${PUBLICS_LIVE.filter((p) => publics.includes(p.value)).map((p) => p.label).join(", ")}`);
  }

  // Discussions de CeFoPExD Chat
  if (conversations.length) {
    const { error } = await supabase.from("chat_messages").insert(conversations.map((c) => ({
      conversation_id: c, auteur_id: user.id, type: "texte", contenu: `${texte}\nRejoindre : ${lien}`, lien,
    })));
    if (error) return { erreur: `Envoi dans le chat impossible : ${error.message}` };
    bilan.push(`${conversations.length} discussion(s) du chat`);
  }

  // E-mails
  const mails = [...(fd.get("email_publics") === "on" && publics.length ? await emailsDesPublics(publics) : []), ...externes]
    .filter((m) => m && m.toLowerCase() !== (user.email ?? "").toLowerCase());
  if (mails.length) {
    const n = await envoyerEmail([...new Set(mails)], `Invitation CeFoPExD Visio : ${s.titre}`, texte, lien);
    bilan.push(`${n || mails.length} e-mail(s)`);
  }
  revalidatePath(`/visio/prete/${s.id}`);
  return { ok: `Invitation envoyée — ${bilan.join(" · ")}.` };
}

/* =============================================
   OUVRIR LA RÉUNION AUX INVITÉS SANS COMPTE (organisateur)
   Toute personne ayant le lien entre avec son nom : indispensable pour une conférence ouverte au public.
   ============================================= */
export async function ouvrirAuxInvites(id: string, salleAttente: boolean): Promise<Etat> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Connectez-vous." };
  const { data: acces } = await supabase.rpc("acces_session", { p_session: id });
  if (acces !== "animateur") return { erreur: "Seul l'organisateur peut ouvrir la réunion aux invités." };
  const { data, error } = await supabase.from("sessions_live").update({ acces: "public", salle_attente: salleAttente }).eq("id", id).select("id");
  if (error || !data?.length) return { erreur: "Modification impossible." };
  revalidatePath(`/visio/prete/${id}`);
  revalidatePath(`/classe/${id}`);
  return { ok: salleAttente
    ? "Réunion ouverte aux invités : ils entrent avec leur nom et vous les admettez depuis la salle d'attente."
    : "Réunion ouverte aux invités : toute personne ayant le lien entre directement avec son nom." };
}
