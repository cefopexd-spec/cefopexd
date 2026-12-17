"use server";

import { getSession, roleActif } from "@/lib/session";

/* =============================================
   POINTAGE : actions appelées par le téléphone de chacun et par la borne
   Toute la vérification (QR signé, horaires, retard, position) est faite par la base.
   ============================================= */
export type ResultatPointage = {
  action: "arrivee" | "depart" | "deja";
  nom: string;
  heure: string;
  categorie: "personnel" | "apprenant";
  retard_min?: number;
  heure_prevue?: string;
  arrivee?: string;
  anticipe?: boolean;
  heure_fin?: string;
  duree_min?: number;
  type?: "arrivee" | "depart";
  jour?: string;
  hors_ligne?: boolean;
};
type Reponse = { ok?: ResultatPointage; erreur?: string; reference?: string; attendre?: boolean };

/* Référence du pointage du jour (preuve affichée sur l'image) */
async function reference(supabase: Awaited<ReturnType<typeof getSession>>["supabase"], uid: string, jour?: string) {
  const j = jour ?? new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const { data } = await supabase.from("pointages").select("id").eq("profil_id", uid).eq("jour", j).maybeSingle();
  return data?.id ? String(data.id).slice(0, 8).toUpperCase() : undefined;
}

const messageErreur = (e: { message?: string } | null) =>
  (e?.message ?? "Pointage impossible.").replace(/^.*?ERROR:\s*/, "");

/* Le QR de la borne contient un lien …/pointage/scan?c=JETON ; on accepte aussi le jeton seul */
export async function extraireJeton(valeur: string) {
  try {
    const u = new URL(valeur);
    return u.searchParams.get("c") ?? "";
  } catch {
    return valeur.trim();
  }
}

export async function pointerMoi(valeur: string, lat: number | null, lng: number | null, appareil: string): Promise<Reponse> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Connectez-vous avec un compte validé pour pointer." };
  const jeton = await extraireJeton(valeur);
  if (!/^\d+\.[0-9a-f]+$/.test(jeton) && !/^AFF\.[PA]\.\d+\.[0-9a-f]+$/.test(jeton)) return { erreur: "Ce QR code n'est pas celui du pointage du CeFoPExD (borne ou affiche)." };
  const { data, error } = await supabase.rpc("pointer", { p_jeton: jeton, p_lat: lat, p_lng: lng, p_appareil: appareil.slice(0, 200) });
  if (error) return { erreur: messageErreur(error) };
  return { ok: data as ResultatPointage, reference: await reference(supabase, user.id) };
}

/* Pointage fait sans Internet, envoyé au retour de la connexion (à l'heure du scan) */
export async function pointerDiffere(id: string, valeur: string, moment: string, lat: number | null, lng: number | null, appareil: string): Promise<Reponse> {
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return { erreur: "Connectez-vous avec un compte validé pour envoyer vos pointages.", attendre: true };
  const jeton = await extraireJeton(valeur);
  if (!/^[0-9a-f-]{36}$/i.test(id) || Number.isNaN(Date.parse(moment))) return { erreur: "Pointage illisible." };
  const { data, error } = await supabase.rpc("pointer_differe", {
    p_id: id, p_jeton: jeton, p_moment: moment, p_lat: lat, p_lng: lng, p_appareil: appareil.slice(0, 180),
  });
  if (error) return { erreur: messageErreur(error) };
  const r = data as ResultatPointage;
  return { ok: r, reference: await reference(supabase, user.id, r.jour) };
}

export async function jetonBorne(): Promise<{ jeton?: string; expire_dans?: number; rotation?: number; erreur?: string }> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("jeton_pointage");
  if (error) return { erreur: messageErreur(error) };
  return data as { jeton: string; expire_dans: number; rotation: number };
}

export async function pointerBadge(code: string): Promise<Reponse> {
  const { supabase } = await getSession();
  if (!code.startsWith("CFX1.")) {
    if (/\/pointage\/scan/.test(code)) return { erreur: "Ce QR code est celui de la borne : scannez plutôt un badge personnel." };
    return { erreur: "Badge non reconnu." };
  }
  const { data, error } = await supabase.rpc("pointer_badge", { p_code: code });
  if (error) return { erreur: messageErreur(error) };
  return { ok: data as ResultatPointage };
}

/* Passage lu par la borne sans Internet, envoyé au retour de la connexion (à l'heure du passage) */
export async function pointerBadgeDiffere(id: string, code: string, moment: string): Promise<Reponse> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Session de la borne expirée : reconnectez-vous.", attendre: true };
  if (!/^[0-9a-f-]{36}$/i.test(id) || Number.isNaN(Date.parse(moment))) return { erreur: "Passage illisible." };
  const { data, error } = await supabase.rpc("pointer_badge_differe", { p_id: id, p_code: code, p_moment: moment });
  if (error) return { erreur: messageErreur(error) };
  return { ok: data as ResultatPointage };
}
