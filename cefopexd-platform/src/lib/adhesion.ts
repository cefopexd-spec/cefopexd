import type { SupabaseClient } from "@supabase/supabase-js";
import { CATEGORIES_ADHESION, INTERETS_ADHESION } from "@/lib/roles";

/* =============================================
   ADHÉSION SIMPLE : données saisies avant la création du compte.
   - Google : gardées une heure dans un cookie, appliquées au retour (/auth/callback)
   - E-mail : enregistrées dans le compte (user_metadata), appliquées à la confirmation
   ============================================= */
export const COOKIE_ADHESION = "cefopexd_adhesion";

export type Adhesion = {
  nom: string;
  prenom: string;
  categorie: string;
  fonction: string;
  organisation: string;
  telephone: string;
  interets: string[];
  motif: string;
};

const coupe = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/* Valide des données d'adhésion (objet, JSON ou cookie encodé). Renvoie null si incomplètes. */
export function lireAdhesion(valeur: unknown): Adhesion | null {
  try {
    const brut = (typeof valeur === "string" ? JSON.parse(decodeURIComponent(valeur)) : valeur) as Record<string, unknown> | null;
    if (!brut || typeof brut !== "object") return null;
    const a: Adhesion = {
      nom: coupe(brut.nom, 120),
      prenom: coupe(brut.prenom, 120),
      categorie: coupe(brut.categorie, 30),
      fonction: coupe(brut.fonction, 120),
      organisation: coupe(brut.organisation, 160),
      telephone: coupe(brut.telephone, 40),
      interets: (Array.isArray(brut.interets) ? brut.interets : [])
        .map(String)
        .filter((i) => INTERETS_ADHESION.some((x) => x.value === i))
        .slice(0, 10),
      motif: coupe(brut.motif, 1000),
    };
    return verifierAdhesion(a) ? null : a;
  } catch {
    return null;
  }
}

/* Message d'erreur lisible, ou chaîne vide si tout est correct */
export function verifierAdhesion(a: Adhesion): string {
  if (a.nom.length < 2 || a.prenom.length < 2) return "Indiquez votre nom et votre prénom.";
  if (!CATEGORIES_ADHESION.some((c) => c.value === a.categorie)) return "Choisissez votre profil (personnel, professeur, intervenant…).";
  if (a.fonction.length < 2) return "Indiquez votre statut ou votre activité.";
  return "";
}

/* Données d'un formulaire d'adhésion */
export function adhesionDepuisFormulaire(fd: FormData): Adhesion {
  const t = (k: string) => String(fd.get(k) ?? "").trim();
  return {
    nom: t("nom").slice(0, 120),
    prenom: t("prenom").slice(0, 120),
    categorie: t("categorie").slice(0, 30),
    fonction: t("fonction").slice(0, 120),
    organisation: t("organisation").slice(0, 160),
    telephone: t("telephone").slice(0, 40),
    interets: fd.getAll("interets").map(String).filter((i) => INTERETS_ADHESION.some((x) => x.value === i)),
    motif: t("motif").slice(0, 1000),
  };
}

/* Enregistre l'adhésion pour l'utilisateur connecté (fonction sécurisée de la base) */
export async function appliquerAdhesion(supabase: SupabaseClient, a: Adhesion) {
  return supabase.rpc("adherer", {
    p_nom: a.nom,
    p_prenom: a.prenom,
    p_categorie: a.categorie,
    p_fonction: a.fonction,
    p_organisation: a.organisation || null,
    p_telephone: a.telephone || null,
    p_interets: a.interets.length ? a.interets : null,
    p_motif: a.motif || null,
  });
}
