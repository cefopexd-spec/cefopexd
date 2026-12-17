"use server";

import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* Modération d'un avis : publier, masquer, supprimer, répondre */
export async function modererAvis(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("avis", ["dg", "admin", "webmaster"]);
    const id = t(fd, "id");
    const action = t(fd, "action");
    const maj =
      action === "publier" ? { statut: "publie" }
      : action === "masquer" ? { statut: "masque" }
      : action === "supprimer" ? { statut: "supprime" }
      : action === "repondre" ? { reponse: t(fd, "reponse").slice(0, 2000) || null, repondu_le: t(fd, "reponse") ? new Date().toISOString() : null }
      : null;
    if (!id || !maj) return { erreur: "Action inconnue." };
    const { error } = await supabase.from("avis").update(maj).eq("id", id);
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/avis");
    revalidatePath("/avis");
    return { ok: action === "repondre" ? "Réponse publiée sous l'avis." : "Avis mis à jour." };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Action impossible." };
  }
}
