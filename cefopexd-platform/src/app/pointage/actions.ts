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
};
type Reponse = { ok?: ResultatPointage; erreur?: string };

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
  return { ok: data as ResultatPointage };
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
