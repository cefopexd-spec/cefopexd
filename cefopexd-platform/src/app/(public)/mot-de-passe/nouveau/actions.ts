"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLES_PERSONNEL, droitsDuRole } from "@/lib/roles";
import type { EtatFormulaire } from "../../mon-compte/actions";

/* Enregistre le nouveau mot de passe du compte connecté (après le lien reçu par e-mail) */
export async function enregistrerNouveauMotDePasse(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const motDePasse = String(fd.get("mot_de_passe") ?? "");
  if (motDePasse.length < 8) return { erreur: "Le mot de passe doit contenir au moins 8 caractères." };
  if (motDePasse !== String(fd.get("confirmation") ?? "")) return { erreur: "Les deux mots de passe ne correspondent pas." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erreur: "Le lien a expiré. Redemandez un lien depuis « Mot de passe oublié »." };

  const { error } = await supabase.auth.updateUser({ password: motDePasse });
  if (error) {
    if (/different|same/i.test(error.message)) return { erreur: "Choisissez un mot de passe différent de l'ancien." };
    if (/weak|short/i.test(error.message)) return { erreur: "Mot de passe trop simple : mélangez lettres, chiffres et signes." };
    return { erreur: "Le mot de passe n'a pas pu être changé : " + error.message };
  }

  const { data: profil } = await supabase.from("profils").select("role, statut, profil_complet").eq("id", user.id).maybeSingle();
  if (profil && !profil.profil_complet) redirect("/rejoindre");
  redirect(profil?.statut === "valide" && ROLES_PERSONNEL.includes(droitsDuRole(profil.role)) ? "/gestion" : "/mon-espace");
}
