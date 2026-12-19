"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertGestion } from "@/lib/session";
import { adminClient } from "@/lib/supabase/admin";

const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const rafraichir = (id?: string) => {
  revalidatePath("/gestion/visiteurs");
  if (id) revalidatePath(`/gestion/visiteurs/${id}`);
};

/* Sortie enregistrée par le personnel (visiteur parti sans scanner) */
export async function enregistrerSortie(fd: FormData) {
  const { supabase, user } = await assertGestion("visiteurs");
  const visite = t(fd, "visite");
  const heure = t(fd, "heure"); // HH:MM facultatif (heure de Lomé = UTC)
  const { data: v } = await supabase.from("visites_portail").select("id, jour, visiteur_id").eq("id", visite).maybeSingle();
  if (!v) return;
  const depart = heure ? new Date(`${v.jour}T${heure}:00Z`).toISOString() : new Date().toISOString();
  await supabase.from("visites_portail").update({ depart, mode_depart: "gestion", agent_depart: user!.id }).eq("id", visite).is("depart", null);
  rafraichir(v.visiteur_id);
}

/* Arrivée enregistrée depuis la gestion pour un visiteur déjà connu */
export async function enregistrerArrivee(fd: FormData) {
  const { supabase, user } = await assertGestion("visiteurs");
  const visiteur = t(fd, "visiteur");
  await supabase.from("visites_portail").insert({
    visiteur_id: visiteur, motif: t(fd, "motif") || null, personne_visitee: t(fd, "personne") || null,
    mode_arrivee: "agent", agent_arrivee: user!.id, appareil: "Gestion",
  });
  rafraichir(visiteur);
}

/* Entrée à confirmer par l'accueil (visiteur signalé) */
export async function basculerBlocage(fd: FormData) {
  const { supabase } = await assertGestion("visiteurs");
  const id = t(fd, "visiteur");
  await supabase.from("visiteurs").update({ bloque: t(fd, "bloque") === "1", note: t(fd, "note") || null }).eq("id", id);
  rafraichir(id);
}

/* Supprimer un visiteur, ses visites et ses photos (Direction) */
export async function supprimerVisiteur(fd: FormData) {
  const { supabase } = await assertGestion("visiteurs", ["dg", "admin"]);
  const id = t(fd, "visiteur");
  const admin = adminClient();
  if (admin) {
    const { data } = await admin.storage.from("visiteurs").list(id, { limit: 100 });
    if (data?.length) await admin.storage.from("visiteurs").remove(data.map((f) => `${id}/${f.name}`));
  }
  await supabase.from("visiteurs").delete().eq("id", id);
  revalidatePath("/gestion/visiteurs");
  redirect("/gestion/visiteurs?vue=registre");
}

/* Nouvelle affiche : l'ancienne (volée, photographiée) ne marche plus */
export async function renouvelerAfficheVisiteurs() {
  const { supabase } = await assertGestion("visiteurs", ["dg", "admin"]);
  const { data } = await supabase.from("visiteurs_reglages").select("version").eq("id", 1).single();
  await supabase.from("visiteurs_reglages").update({
    code: crypto.randomUUID().replace(/-/g, "").slice(0, 18), version: (data?.version ?? 1) + 1, updated_at: new Date().toISOString(),
  }).eq("id", 1);
  revalidatePath("/gestion/visiteurs/affiche");
}

/* Ouvrir / fermer l'enregistrement par affiche */
export async function basculerPortail(fd: FormData) {
  const { supabase } = await assertGestion("visiteurs", ["dg", "admin"]);
  await supabase.from("visiteurs_reglages").update({ actif: t(fd, "actif") === "1", updated_at: new Date().toISOString() }).eq("id", 1);
  revalidatePath("/gestion/visiteurs/affiche");
}
