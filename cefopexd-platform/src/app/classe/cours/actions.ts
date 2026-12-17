"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import type { FichierPartage } from "@/lib/envoi-fichier";
import { COULEURS_COURS, GENRES_DEVOIR } from "@/lib/campus";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const GESTION = ["dg", "admin", "pedagogique"];
const ENSEIGNANTS = ["professeur", ...GESTION];
const page = (id: string) => `/classe/cours/${id}`;

/* Un fichier envoyé depuis le navigateur doit être rangé dans le dossier du cours, au nom de son auteur */
function fichierValide(f: FichierPartage | null | undefined, cours: string, user: string) {
  if (!f) return null;
  if (typeof f.cle !== "string" || !f.cle.startsWith(`cours/${cours}/${user}/`) || f.cle.includes("..")) return null;
  return {
    cle: f.cle,
    stockage: f.stockage === "r2" ? "r2" : "supabase",
    nom_fichier: String(f.nom ?? "fichier").slice(0, 200),
    mime: String(f.mime ?? "").slice(0, 120) || null,
    taille: Number(f.taille) || null,
  };
}

async function acces(cours: string) {
  const s = await getSession();
  if (!s.user || !roleActif(s.profil)) return { ...s, droit: null as string | null };
  const { data } = await s.supabase.rpc("acces_cours", { p_cours: cours });
  return { ...s, droit: (data as string | null) ?? null };
}

/* =============================================
   COURS : créer, modifier, publier, supprimer
   ============================================= */
export async function enregistrerCours(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!user || !role || !ENSEIGNANTS.includes(role)) return { erreur: "Seuls les professeurs et la pédagogie créent des cours." };
  const id = t(fd, "id");
  const couleur = t(fd, "couleur");
  const champs = {
    titre: t(fd, "titre").slice(0, 160),
    description: t(fd, "description").slice(0, 4000) || null,
    objectifs: t(fd, "objectifs").slice(0, 4000) || null,
    filiere_id: t(fd, "filiere_id") || null,
    matiere_id: t(fd, "matiere_id") || null,
    niveau: t(fd, "niveau").slice(0, 80) || null,
    couleur: COULEURS_COURS.includes(couleur) ? couleur : COULEURS_COURS[0],
    publie: fd.get("publie") === "on",
    ...(t(fd, "professeur_id") && GESTION.includes(role) ? { professeur_id: t(fd, "professeur_id") } : {}),
  };
  if (champs.titre.length < 2) return { erreur: "Donnez un titre au cours." };
  const { data, error } = id
    ? await supabase.from("cours").update(champs).eq("id", id).select("id").single()
    : await supabase.from("cours").insert(champs).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Enregistrement impossible." };
  revalidatePath("/classe");
  redirect(page(data.id));
}

export async function basculerPublication(_: Etat, fd: FormData): Promise<Etat> {
  const id = t(fd, "id");
  const { supabase, droit } = await acces(id);
  if (droit !== "enseignant") return { erreur: "Action réservée à l'enseignant du cours." };
  const { error } = await supabase.from("cours").update({ publie: fd.get("publie") === "1" }).eq("id", id);
  if (error) return { erreur: error.message };
  revalidatePath(page(id));
  revalidatePath("/classe");
  return { ok: fd.get("publie") === "1" ? "Cours publié : les étudiants y ont accès." : "Cours retiré : seuls les enseignants le voient." };
}

export async function supprimerCours(_: Etat, fd: FormData): Promise<Etat> {
  const id = t(fd, "id");
  const { supabase, droit } = await acces(id);
  if (droit !== "enseignant") return { erreur: "Action réservée à l'enseignant du cours." };
  if (t(fd, "confirmation").toUpperCase() !== "SUPPRIMER") return { erreur: "Écrivez SUPPRIMER pour confirmer." };
  const { error } = await supabase.from("cours").delete().eq("id", id);
  if (error) return { erreur: error.message };
  revalidatePath("/classe");
  redirect("/classe");
}

/* =============================================
   CONTENUS : vidéos, documents, liens, textes (par chapitre)
   ============================================= */
export async function ajouterRessource(cours: string, r: {
  chapitre?: string; titre: string; description?: string; type: string; url?: string; contenu?: string; ordre?: number; fichier?: FichierPartage | null;
}): Promise<Etat> {
  const { supabase, user, droit } = await acces(cours);
  if (!user || droit !== "enseignant") return { erreur: "Seul l'enseignant du cours dépose des contenus." };
  if (!["video", "document", "lien", "texte"].includes(r.type)) return { erreur: "Type de contenu invalide." };
  const fichier = fichierValide(r.fichier, cours, user.id);
  const url = String(r.url ?? "").trim();
  if ((r.type === "video" || r.type === "document") && !fichier && !/^https:\/\//.test(url)) return { erreur: "Ajoutez un fichier ou un lien https." };
  if (r.type === "lien" && !/^https?:\/\//.test(url)) return { erreur: "Le lien doit commencer par https://" };
  if (r.type === "texte" && !String(r.contenu ?? "").trim()) return { erreur: "Écrivez le texte de la leçon." };
  const titre = String(r.titre ?? "").trim() || fichier?.nom_fichier || "";
  if (!titre) return { erreur: "Donnez un titre au contenu." };
  const { error } = await supabase.from("cours_ressources").insert({
    cours_id: cours,
    chapitre: String(r.chapitre ?? "").trim().slice(0, 160) || null,
    titre: titre.slice(0, 200),
    description: String(r.description ?? "").trim().slice(0, 2000) || null,
    type: r.type,
    url: url || null,
    contenu: r.type === "texte" ? String(r.contenu).slice(0, 20000) : null,
    ordre: Math.max(0, Math.min(9999, Number(r.ordre) || 0)),
    ...(fichier ?? {}),
  });
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: "Contenu ajouté." };
}

export async function supprimerRessource(_: Etat, fd: FormData): Promise<Etat> {
  const cours = t(fd, "cours");
  const { supabase, droit } = await acces(cours);
  if (droit !== "enseignant") return { erreur: "Action réservée à l'enseignant." };
  const { error } = await supabase.from("cours_ressources").delete().eq("id", t(fd, "id")).eq("cours_id", cours);
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: "Contenu retiré." };
}

/* =============================================
   DEVOIRS, EXPOSÉS, PROJETS — et travaux rendus
   ============================================= */
export async function creerDevoir(cours: string, d: {
  titre: string; consignes?: string; genre: string; date_limite?: string; bareme?: number; fichier?: FichierPartage | null;
}): Promise<Etat> {
  const { supabase, user, droit } = await acces(cours);
  if (!user || droit !== "enseignant") return { erreur: "Seul l'enseignant du cours donne des devoirs." };
  const titre = String(d.titre ?? "").trim();
  if (titre.length < 2) return { erreur: "Donnez un titre au devoir." };
  const limite = d.date_limite && !Number.isNaN(Date.parse(d.date_limite)) ? new Date(d.date_limite).toISOString() : null;
  const fichier = fichierValide(d.fichier, cours, user.id);
  const { error } = await supabase.from("cours_devoirs").insert({
    cours_id: cours,
    titre: titre.slice(0, 200),
    consignes: String(d.consignes ?? "").trim().slice(0, 8000) || null,
    genre: GENRES_DEVOIR[d.genre] ? d.genre : "devoir",
    date_limite: limite,
    bareme: Math.max(1, Math.min(1000, Number(d.bareme) || 20)),
    ...(fichier ? { cle: fichier.cle, stockage: fichier.stockage, nom_fichier: fichier.nom_fichier } : {}),
  });
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: "Devoir publié : les étudiants du cours sont prévenus." };
}

export async function supprimerDevoir(_: Etat, fd: FormData): Promise<Etat> {
  const cours = t(fd, "cours");
  const { supabase, droit } = await acces(cours);
  if (droit !== "enseignant") return { erreur: "Action réservée à l'enseignant." };
  const { error } = await supabase.from("cours_devoirs").delete().eq("id", t(fd, "id")).eq("cours_id", cours);
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: "Devoir supprimé." };
}

export async function rendreDevoir(cours: string, devoir: string, r: { commentaire?: string; fichier?: FichierPartage | null }): Promise<Etat> {
  const { supabase, user, profil, droit } = await acces(cours);
  if (!user || !droit) return { erreur: "Ce cours ne vous est pas ouvert." };
  const { data: d } = await supabase.from("cours_devoirs").select("id").eq("id", devoir).eq("cours_id", cours).maybeSingle();
  if (!d) return { erreur: "Devoir introuvable." };
  const { data: existant } = await supabase.from("cours_rendus").select("id, corrige_le, cle, stockage, nom_fichier, taille")
    .eq("devoir_id", devoir).eq("auteur_id", user.id).maybeSingle();
  if (existant?.corrige_le) return { erreur: "Ce travail a déjà été corrigé : il ne peut plus être modifié." };
  const fichier = fichierValide(r.fichier, cours, user.id);
  const commentaire = String(r.commentaire ?? "").trim().slice(0, 8000) || null;
  if (!fichier && !commentaire && !existant?.cle) return { erreur: "Joignez votre fichier ou écrivez votre réponse." };
  const ligne = {
    devoir_id: devoir, auteur_id: user.id, auteur_nom: nomComplet(profil), commentaire,
    ...(fichier ? { cle: fichier.cle, stockage: fichier.stockage, nom_fichier: fichier.nom_fichier, mime: fichier.mime, taille: fichier.taille } : {}),
  };
  const { error } = existant
    ? await supabase.from("cours_rendus").update(ligne).eq("id", existant.id)
    : await supabase.from("cours_rendus").insert(ligne);
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: existant ? "Votre travail a été mis à jour." : "Travail rendu : votre professeur est prévenu." };
}

export async function noterRendu(_: Etat, fd: FormData): Promise<Etat> {
  const cours = t(fd, "cours");
  const { supabase, droit } = await acces(cours);
  if (droit !== "enseignant") return { erreur: "Seul l'enseignant note les travaux." };
  const note = t(fd, "note").replace(",", ".");
  const n = note === "" ? null : Number(note);
  if (n !== null && (Number.isNaN(n) || n < 0 || n > 1000)) return { erreur: "Note invalide." };
  // L'étudiant est prévenu par la base (déclencheur notifier_campus)
  const { data: rendu, error } = await supabase.from("cours_rendus")
    .update({ note: n, appreciation: t(fd, "appreciation").slice(0, 4000) || null })
    .eq("id", t(fd, "id")).select("id").single();
  if (error || !rendu) return { erreur: error?.message ?? "Travail introuvable." };
  revalidatePath(page(cours));
  return { ok: "Correction enregistrée : l'étudiant est prévenu." };
}

/* =============================================
   QUIZ : création (bonnes réponses gardées à part) et passage
   ============================================= */
type QuestionSaisie = { texte: string; choix: string[]; bonnes: number[]; points: number };

export async function enregistrerQuiz(cours: string, q: {
  id?: string; titre: string; consignes?: string; duree_min?: number | null; tentatives_max?: number; publie?: boolean; questions: QuestionSaisie[];
}): Promise<Etat & { id?: string }> {
  const { supabase, droit } = await acces(cours);
  if (droit !== "enseignant") return { erreur: "Seul l'enseignant du cours crée des quiz." };
  const titre = String(q.titre ?? "").trim();
  if (titre.length < 2) return { erreur: "Donnez un titre au quiz." };
  const questions = (Array.isArray(q.questions) ? q.questions : []).slice(0, 100).map((x) => {
    const choix = (Array.isArray(x.choix) ? x.choix : []).map((c) => String(c ?? "").trim().slice(0, 400)).filter(Boolean).slice(0, 10);
    const bonnes = [...new Set((Array.isArray(x.bonnes) ? x.bonnes : []).map(Number))].filter((i) => i >= 0 && i < choix.length).sort((a, b) => a - b);
    return { texte: String(x.texte ?? "").trim().slice(0, 1000), choix, bonnes, points: Math.max(0.5, Math.min(100, Number(x.points) || 1)) };
  });
  if (!questions.length) return { erreur: "Ajoutez au moins une question." };
  const i = questions.findIndex((x) => !x.texte || x.choix.length < 2 || !x.bonnes.length);
  if (i >= 0) return { erreur: `Question ${i + 1} : écrivez l'énoncé, au moins deux choix, et cochez la ou les bonnes réponses.` };
  const ligne = {
    cours_id: cours, titre: titre.slice(0, 200), consignes: String(q.consignes ?? "").trim().slice(0, 4000) || null,
    questions: questions.map(({ texte, choix, points, bonnes }) => ({ texte, choix, points, multiple: bonnes.length > 1 })),
    duree_min: q.duree_min ? Math.max(1, Math.min(300, Number(q.duree_min))) : null,
    tentatives_max: Math.max(1, Math.min(20, Number(q.tentatives_max) || 1)),
    publie: !!q.publie,
  };
  const { data, error } = q.id
    ? await supabase.from("cours_quiz").update(ligne).eq("id", q.id).eq("cours_id", cours).select("id").single()
    : await supabase.from("cours_quiz").insert(ligne).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "Enregistrement impossible." };
  const { error: e2 } = await supabase.from("cours_quiz_corriges").upsert({ quiz_id: data.id, reponses: questions.map((x) => x.bonnes) });
  if (e2) return { erreur: e2.message };
  revalidatePath(page(cours));
  return { ok: ligne.publie ? "Quiz publié." : "Quiz enregistré (brouillon, invisible des étudiants).", id: data.id };
}

export async function basculerQuiz(_: Etat, fd: FormData): Promise<Etat> {
  const cours = t(fd, "cours");
  const { supabase, droit } = await acces(cours);
  if (droit !== "enseignant") return { erreur: "Action réservée à l'enseignant." };
  const action = t(fd, "action");
  const { error } = action === "supprimer"
    ? await supabase.from("cours_quiz").delete().eq("id", t(fd, "id")).eq("cours_id", cours)
    : await supabase.from("cours_quiz").update({ publie: action === "publier" }).eq("id", t(fd, "id")).eq("cours_id", cours);
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: action === "supprimer" ? "Quiz supprimé." : action === "publier" ? "Quiz publié." : "Quiz retiré." };
}

export async function soumettreQuiz(cours: string, quiz: string, reponses: number[][]): Promise<Etat & { score?: number; total?: number; corrige?: number[][]; restantes?: number }> {
  const { supabase, droit } = await acces(cours);
  if (!droit) return { erreur: "Ce cours ne vous est pas ouvert." };
  const propres = (Array.isArray(reponses) ? reponses : []).slice(0, 100).map((r) => (Array.isArray(r) ? r.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 10) : []));
  const { data, error } = await supabase.rpc("soumettre_quiz", { p_quiz: quiz, p_reponses: propres });
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return data as { score: number; total: number; corrige: number[][]; restantes: number };
}

/* =============================================
   QUESTIONS DES ÉTUDIANTS ET RÉPONSES
   ============================================= */
export async function poserQuestion(cours: string, q: { contenu: string; parent_id?: string | null; fichier?: FichierPartage | null }): Promise<Etat> {
  const { supabase, user, profil, droit } = await acces(cours);
  if (!user || !droit) return { erreur: "Ce cours ne vous est pas ouvert." };
  const contenu = String(q.contenu ?? "").trim();
  if (!contenu) return { erreur: "Écrivez votre message." };
  const fichier = fichierValide(q.fichier, cours, user.id);
  const { error } = await supabase.from("cours_questions").insert({
    cours_id: cours, parent_id: q.parent_id || null, auteur_id: user.id, auteur_nom: nomComplet(profil), contenu: contenu.slice(0, 4000),
    ...(fichier ? { cle: fichier.cle, stockage: fichier.stockage, nom_fichier: fichier.nom_fichier } : {}),
  });
  if (error) return { erreur: error.message };
  if (q.parent_id && droit === "enseignant") await supabase.from("cours_questions").update({ resolue: true }).eq("id", q.parent_id);
  revalidatePath(page(cours));
  return { ok: q.parent_id ? "Réponse publiée." : "Question envoyée : le professeur est prévenu." };
}

export async function gererQuestion(_: Etat, fd: FormData): Promise<Etat> {
  const cours = t(fd, "cours");
  const { supabase, droit } = await acces(cours);
  if (!droit) return { erreur: "Ce cours ne vous est pas ouvert." };
  const id = t(fd, "id");
  const action = t(fd, "action");
  const { error } = action === "supprimer"
    ? await supabase.from("cours_questions").delete().eq("id", id).eq("cours_id", cours)
    : await supabase.from("cours_questions").update({ resolue: action === "resolue" }).eq("id", id).eq("cours_id", cours);
  if (error) return { erreur: error.message };
  revalidatePath(page(cours));
  return { ok: action === "supprimer" ? "Message supprimé." : "Question mise à jour." };
}
