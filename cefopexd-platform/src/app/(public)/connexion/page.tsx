import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, GraduationCap, KeyRound, LogIn, MessagesSquare, MonitorPlay, ShieldCheck, Users } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/SupabaseForm";
import { seConnecterPersonnel } from "./actions";
import PageHeader from "@/components/PageHeader";
import GoogleButton from "@/components/auth/GoogleButton";
import { getProfil } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Connexion",
  description: "Connectez-vous à votre espace CeFoPExD, ou rejoignez la plateforme comme étudiant ou comme membre.",
};

type Props = { searchParams: Promise<{ next?: string; erreur?: string }> };

/* =============================================
   CONNEXION (Google ou e-mail + mot de passe)
   et accès aux deux parcours d'inscription
   ============================================= */
export default async function ConnexionPage({ searchParams }: Props) {
  const { next, erreur } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/mon-espace";

  // Déjà connecté : direction la page demandée
  if (await getProfil()) redirect(safeNext);

  return (
    <>
      <PageHeader
        title="Connexion à votre espace"
        intro="Retrouvez votre espace, votre messagerie et vos cours en ligne. Nouveau ? Rejoignez la plateforme en tant qu'étudiant ou en tant que membre."
        crumbs={[{ label: "Connexion" }]}
      />
      <section className="section">
        <div className="container auth-layout">
          <div className="auth-card">
            {erreur && (
              <p className="google-error" role="alert">
                {erreur === "lien"
                  ? "Ce lien de confirmation n'est plus valide. Connectez-vous, ou recommencez votre inscription."
                  : "La connexion n'a pas abouti. Réessayez, ou contactez-nous si le problème persiste."}
              </p>
            )}
            <h2><LogIn size={22} /> Se connecter</h2>
            <GoogleButton next={safeNext} label="Continuer avec Google" />

            <div className="auth-separateur"><span>ou avec votre e-mail</span></div>
            <ActionForm action={seConnecterPersonnel} submitLabel="Se connecter" className="g-form" submitClassName="btn-hero-primary form-submit">
              <input type="hidden" name="next" value={next ?? ""} />
              <Field label="E-mail ou pseudo" name="identifiant" required autoComplete="username" />
              <Field label="Mot de passe" name="mot_de_passe" type="password" required autoComplete="current-password" />
            </ActionForm>
            <p className="auth-oublie"><Link href="/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
            <p className="auth-small">
              <KeyRound size={15} />
              <span>Personnel du centre : utilisez l&#39;e-mail ou le pseudo et le mot de passe reçus de la Direction.</span>
            </p>
            <p className="auth-small">
              <ShieldCheck size={15} />
              <span>
                En continuant, vous acceptez nos <Link href="/conditions-utilisation">conditions d&#39;utilisation</Link> et
                notre <Link href="/confidentialite">politique de confidentialité</Link>.
              </span>
            </p>
          </div>

          <aside className="auth-nouveau">
            <h2 className="block-title">Nouveau sur la plateforme ?</h2>
            <Link href="/inscription/formulaire" className="auth-parcours is-etudiant">
              <span className="auth-parcours-ico"><GraduationCap size={22} /></span>
              <span>
                <strong>Je suis étudiant / futur apprenant</strong>
                <small>Pré-inscription en ligne, dossier étudié avant l&#39;inscription définitive.</small>
              </span>
              <ArrowRight size={18} />
            </Link>
            <Link href="/adhesion" className="auth-parcours is-membre">
              <span className="auth-parcours-ico"><Users size={22} /></span>
              <span>
                <strong>Personnel, professeur ou autre membre</strong>
                <small>Inscription simple : votre espace est ouvert tout de suite.</small>
              </span>
              <ArrowRight size={18} />
            </Link>
            <ul className="auth-inclus">
              <li><MessagesSquare size={16} /> Messagerie, appels audio et vidéo</li>
              <li><MonitorPlay size={16} /> Cours en ligne, colloques et directs</li>
            </ul>
          </aside>
        </div>
      </section>
    </>
  );
}
