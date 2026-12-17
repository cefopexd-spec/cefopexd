"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { ROLES_PERSONNEL, droitsDuRole } from "@/lib/roles";
import type { EtatFormulaire } from "../mon-compte/actions";

const texte = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* Connexion par e-mail OU pseudo + mot de passe (personnel, membres inscrits avec leur e-mail) */
export async function seConnecterPersonnel(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const identifiant = texte(fd, "identifiant").toLowerCase();
  const motDePasse = String(fd.get("mot_de_passe") ?? "");
  const next = texte(fd, "next");
  if (!identifiant || !motDePasse) return { erreur: "Indiquez votre e-mail (ou pseudo) et votre mot de passe." };

  let email = identifiant;
  if (!identifiant.includes("@")) {
    // Pseudo : on retrouve l'e-mail correspondant côté serveur
    const admin = adminClient();
    if (!admin) return { erreur: "Connexion par pseudo indisponible pour le moment : utilisez votre adresse e-mail." };
    const { data } = await admin.from("profils").select("email").eq("pseudo", identifiant).maybeSingle();
    if (!data) return { erreur: "Identifiant ou mot de passe incorrect." };
    email = data.email;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: motDePasse });
  if (error) return { erreur: "Identifiant ou mot de passe incorrect." };

  if (next && next.startsWith("/") && !next.startsWith("//")) redirect(next);
  // Le personnel arrive sur son espace de gestion, les autres membres sur leur espace
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profil } = user ? await supabase.from("profils").select("role, statut, profil_complet").eq("id", user.id).maybeSingle() : { data: null };
  if (profil && !profil.profil_complet) redirect("/rejoindre");
  redirect(profil?.statut === "valide" && ROLES_PERSONNEL.includes(droitsDuRole(profil.role)) ? "/gestion" : "/mon-espace");
}
