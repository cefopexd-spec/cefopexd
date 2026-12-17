"use server";

import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";

type Etat = { erreur?: string; ok?: string };

/* Validation rapide d'un compte membre (secrétariat, webmaster, administration, Direction) */
export async function validerMembre(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("validations", ["dg", "admin", "secretaire", "webmaster"]);
    const id = String(fd.get("id") ?? "");
    const decision = String(fd.get("decision") ?? "");
    const { error } = await supabase.rpc("valider_compte_membre", { p_profil: id, p_decision: decision });
    if (error) return { erreur: error.message.replace(/^.*?ERROR:\s*/, "") };
    revalidatePath("/gestion/validations");
    revalidatePath("/gestion/comptes");
    return { ok: decision === "valide" ? "Compte validé : la personne est prévenue." : "Demande refusée." };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Action impossible." };
  }
}
