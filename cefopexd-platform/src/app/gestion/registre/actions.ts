"use server";

import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* Modification des informations d'une personne (Directeur Général) */
export async function majFiche(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("registre", ["dg"]);
    const id = t(fd, "id");
    const champs = {
      prenom: t(fd, "prenom").slice(0, 80) || null,
      nom: t(fd, "nom").slice(0, 80) || null,
      telephone: t(fd, "telephone").slice(0, 30) || null,
      fonction: t(fd, "fonction").slice(0, 120) || null,
      organisation: t(fd, "organisation").slice(0, 160) || null,
      service: t(fd, "service").slice(0, 120) || null,
      date_naissance: t(fd, "date_naissance") || null,
      lieu_naissance: t(fd, "lieu_naissance").slice(0, 120) || null,
    };
    const { error } = await supabase.from("profils").update(champs).eq("id", id);
    if (error) return { erreur: error.message };
    revalidatePath(`/gestion/registre/${id}`);
    revalidatePath("/gestion/registre");
    return { ok: "Informations enregistrées." };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Modification impossible." };
  }
}
