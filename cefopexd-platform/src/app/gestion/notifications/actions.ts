"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";

/* Rubrique ouverte : ses notifications passent en « lues » */
export async function marquerLuesRubrique(href: string) {
  if (!/^\/[a-z0-9/_-]*$/i.test(href)) return;
  const { supabase, user } = await getSession();
  if (!user) return;
  let q = supabase.from("notifications").update({ lu: true }).eq("destinataire_id", user.id).eq("lu", false);
  q = href === "/gestion" ? q.eq("lien", "/gestion") : q.or(`lien.eq.${href},lien.like.${href}/*,lien.like.${href}?*,lien.like.${href}#*`);
  await q;
  revalidatePath("/gestion", "layout");
}

export async function marquerToutLu() {
  const { supabase, user } = await getSession();
  if (!user) return;
  await supabase.from("notifications").update({ lu: true }).eq("destinataire_id", user.id).eq("lu", false);
  revalidatePath("/gestion", "layout");
  revalidatePath("/mon-espace");
}
