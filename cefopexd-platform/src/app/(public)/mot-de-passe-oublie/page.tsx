import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/SupabaseForm";
import PageHeader from "@/components/PageHeader";
import { demanderNouveauMotDePasse } from "./actions";

export const metadata: Metadata = {
  title: "Mot de passe oublié",
  description: "Recevez par e-mail un lien pour choisir un nouveau mot de passe pour votre espace CeFoPExD.",
};

/* =============================================
   MOT DE PASSE OUBLIÉ : demande du lien par e-mail
   ============================================= */
export default function MotDePasseOubliePage() {
  return (
    <>
      <PageHeader
        title="Mot de passe oublié"
        intro="Indiquez l'adresse e-mail ou le pseudo de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe."
        crumbs={[{ label: "Connexion", href: "/connexion" }, { label: "Mot de passe oublié" }]}
      />
      <section className="section">
        <div className="container" style={{ maxWidth: 560 }}>
          <div className="auth-card">
            <h2><KeyRound size={22} /> Nouveau mot de passe</h2>
            <ActionForm action={demanderNouveauMotDePasse} submitLabel="Recevoir le lien par e-mail" className="g-form" submitClassName="btn-hero-primary form-submit">
              <Field label="E-mail ou pseudo" name="identifiant" required autoComplete="username" />
            </ActionForm>
            <p className="auth-small">
              <Mail size={15} />
              <span>Le lien arrive en quelques instants. Vous ne le voyez pas ? Regardez dans les courriers indésirables (spam).</span>
            </p>
            <p className="auth-small">
              <KeyRound size={15} />
              <span>Compte ouvert avec Google : vous pouvez aussi simplement utiliser « Continuer avec Google », ou créer ici un mot de passe pour vous connecter sans Google.</span>
            </p>
            <p className="auth-small">
              <ArrowLeft size={15} />
              <span><Link href="/connexion">Retour à la connexion</Link></span>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
