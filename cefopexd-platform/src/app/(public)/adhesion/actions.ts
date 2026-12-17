"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { signalerAdhesion } from "@/lib/adhesion-notif";
import { adminClient, MESSAGE_CLE_MANQUANTE } from "@/lib/supabase/admin";
import { envoyerEmail } from "@/lib/email";
import { adhesionDepuisFormulaire, appliquerAdhesion, verifierAdhesion } from "@/lib/adhesion";
import type { EtatFormulaire } from "../mon-compte/actions";

const BIENVENUE = "/mon-espace?bienvenue=membre";

/* Personne déjà connectée (compte Google ou e-mail) : adhésion immédiate */
export async function adhererConnecte(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const { supabase, user } = await getSession();
  if (!user) return { erreur: "Votre session a expiré. Reconnectez-vous." };
  const a = adhesionDepuisFormulaire(fd);
  const erreur = verifierAdhesion(a);
  if (erreur) return { erreur };
  const { data, error } = await appliquerAdhesion(supabase, a);
  if (error) return { erreur: error.message };
  await signalerAdhesion(a, (data as { demande?: string | null } | null)?.demande ?? null);
  revalidatePath("/mon-espace");
  redirect(BIENVENUE);
}

/* Nouveau compte avec e-mail et mot de passe :
   le compte est créé, puis un lien de confirmation est envoyé à l'adresse indiquée.
   L'adhésion est appliquée quand la personne clique sur le lien (/auth/confirmer). */
export async function adhererParEmail(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  if (String(fd.get("site_web") ?? "")) return { ok: "Merci !" }; // champ piège anti-robots
  const a = adhesionDepuisFormulaire(fd);
  const erreur = verifierAdhesion(a);
  if (erreur) return { erreur };

  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const motDePasse = String(fd.get("mot_de_passe") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erreur: "Adresse e-mail invalide." };
  if (motDePasse.length < 8) return { erreur: "Le mot de passe doit contenir au moins 8 caractères." };
  if (motDePasse !== String(fd.get("confirmation") ?? "")) return { erreur: "Les deux mots de passe ne correspondent pas." };
  if (fd.get("cgu") !== "on") return { erreur: "Acceptez les conditions d'utilisation pour continuer." };

  const admin = adminClient();
  if (!admin) return { erreur: MESSAGE_CLE_MANQUANTE };

  const { data, error } = await admin.auth.admin.generateLink({
    type: "signup",
    email,
    password: motDePasse,
    options: { data: { given_name: a.prenom, family_name: a.nom, full_name: `${a.prenom} ${a.nom}`, adhesion: a } },
  });
  if (error || !data?.properties?.hashed_token) {
    if (/already|registered|exists/i.test(error?.message ?? "")) {
      return { erreur: "Un compte existe déjà avec cette adresse. Connectez-vous, puis complétez votre adhésion depuis votre espace." };
    }
    return { erreur: "Création du compte impossible : " + (error?.message ?? "erreur inconnue") };
  }

  const lien = `/auth/confirmer?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=signup&next=${encodeURIComponent(BIENVENUE)}`;
  const envoyes = await envoyerEmail(
    [email],
    "Confirmez votre adhésion au CeFoPExD",
    `Bonjour ${a.prenom},\n\nMerci de rejoindre la plateforme du CeFoPExD. Cliquez sur le bouton ci-dessous pour confirmer votre adresse e-mail et ouvrir votre espace personnel.\n\nCe lien est valable 24 heures. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    lien
  );
  if (!envoyes) {
    // E-mail impossible à envoyer : on retire le compte pour permettre un nouvel essai
    if (data.user?.id) await admin.auth.admin.deleteUser(data.user.id);
    return { erreur: "L'e-mail de confirmation n'a pas pu être envoyé. Réessayez dans un instant, ou créez votre compte avec Google." };
  }
  return { ok: `Presque terminé ! Un lien de confirmation a été envoyé à ${email}. Ouvrez-le pour activer votre espace (pensez à vérifier les courriers indésirables).` };
}
