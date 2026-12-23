"use server";

import { adminClient } from "@/lib/supabase/admin";
import { envoyerEmail } from "@/lib/email";
import type { EtatFormulaire } from "../mon-compte/actions";

const REPONSE =
  "Si un compte correspond, un lien pour choisir un nouveau mot de passe vient d'être envoyé à son adresse e-mail. Ouvrez-le dans l'heure (pensez aux courriers indésirables).";

/* Envoie par e-mail un lien pour choisir un nouveau mot de passe.
   La réponse est toujours la même, que le compte existe ou non. */
export async function demanderNouveauMotDePasse(_: EtatFormulaire, fd: FormData): Promise<EtatFormulaire> {
  const identifiant = String(fd.get("identifiant") ?? "").trim().toLowerCase();
  if (identifiant.length < 3) return { erreur: "Indiquez votre adresse e-mail ou votre pseudo." };

  const admin = adminClient();
  if (!admin) return { erreur: "Service momentanément indisponible. Contactez la Direction du centre." };

  const { data: profil } = await admin
    .from("profils")
    .select("id, email, prenom")
    .eq(identifiant.includes("@") ? "email" : "pseudo", identifiant)
    .maybeSingle();
  if (!profil?.email) return { ok: REPONSE };

  // Anti-abus : un seul envoi toutes les 2 minutes pour un même compte
  const { data: u } = await admin.auth.admin.getUserById(profil.id);
  const dernier = u?.user?.recovery_sent_at ? new Date(u.user.recovery_sent_at).getTime() : 0;
  if (Date.now() - dernier < 120_000) return { ok: REPONSE };

  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: profil.email });
  if (error || !data?.properties?.hashed_token) {
    console.error("Lien de réinitialisation impossible :", error?.message);
    return { erreur: "Le lien n'a pas pu être préparé. Réessayez dans un instant." };
  }

  const lien = `/auth/confirmer?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery&next=${encodeURIComponent("/mot-de-passe/nouveau")}`;
  const envoyes = await envoyerEmail(
    [profil.email],
    "Choisissez un nouveau mot de passe – CeFoPExD",
    `Bonjour${profil.prenom ? " " + profil.prenom : ""},\n\nVous avez demandé à changer le mot de passe de votre espace CeFoPExD. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.\n\nCe lien n'est valable qu'une fois et pendant une heure. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.`,
    lien
  );
  if (!envoyes) return { erreur: "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant, ou contactez la Direction du centre." };
  return { ok: REPONSE };
}
