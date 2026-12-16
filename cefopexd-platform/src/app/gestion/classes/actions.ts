"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* Code lisible sans caractères ambigus (0/O, 1/I) : CEF-ABCD-2345 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const bloc = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const nouveauCode = () => `CEF-${bloc()}-${bloc()}`;

/* =============================================
   CLÉS D'ACCÈS AUX FORMATIONS EN LIGNE
   ============================================= */
export async function genererCles(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase, user } = await assertGestion("classes", ["dg", "admin", "pedagogique", "secretaire"]);
    const portee = t(fd, "portee");
    const nombre = Math.min(200, Math.max(1, Number(t(fd, "nombre") || 1)));
    const max = t(fd, "max_utilisations") ? Number(t(fd, "max_utilisations")) : null;
    const expire = t(fd, "expire_le") ? new Date(`${t(fd, "expire_le")}T23:59:59Z`).toISOString() : null;
    if (!["filiere", "session", "toutes"].includes(portee)) return { erreur: "Choisissez la portée de la clé." };
    if (portee === "filiere" && !t(fd, "filiere_id")) return { erreur: "Choisissez la filière." };
    if (portee === "session" && !t(fd, "session_id")) return { erreur: "Choisissez la session." };
    const lignes = Array.from({ length: nombre }, () => ({
      code: nouveauCode(), libelle: t(fd, "libelle") || null, portee,
      filiere_id: portee === "filiere" ? t(fd, "filiere_id") : null,
      session_id: portee === "session" ? t(fd, "session_id") : null,
      max_utilisations: max, expire_le: expire, cree_par: user!.id,
    }));
    const { error } = await supabase.from("cles_acces").insert(lignes);
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/classes");
    return { ok: `${nombre} clé(s) créée(s). Remettez-les aux apprenants : ils les activent dans la Classe virtuelle.` };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Création impossible." };
  }
}

export async function basculerCle(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("classes", ["dg", "admin", "pedagogique", "secretaire"]);
    const { error } = await supabase.from("cles_acces").update({ actif: t(fd, "actif") === "1" }).eq("id", t(fd, "id"));
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/classes");
    return { ok: "Clé mise à jour." };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Action impossible." };
  }
}
