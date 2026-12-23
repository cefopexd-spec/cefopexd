import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, ShieldCheck } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/SupabaseForm";
import PageHeader from "@/components/PageHeader";
import { getProfil } from "@/lib/auth";
import { enregistrerNouveauMotDePasse } from "./actions";

export const metadata: Metadata = { title: "Choisir un nouveau mot de passe", robots: { index: false } };

/* =============================================
   NOUVEAU MOT DE PASSE (ouvert depuis le lien reçu par e-mail)
   ============================================= */
export default async function NouveauMotDePassePage() {
  const profil = await getProfil();
  return (
    <>
      <PageHeader
        title="Choisir un nouveau mot de passe"
        intro="Choisissez le mot de passe que vous utiliserez désormais pour vous connecter."
        crumbs={[{ label: "Connexion", href: "/connexion" }, { label: "Nouveau mot de passe" }]}
      />
      <section className="section">
        <div className="container" style={{ maxWidth: 560 }}>
          <div className="auth-card">
            {profil ? (
              <>
                <h2><KeyRound size={22} /> Nouveau mot de passe</h2>
                <ActionForm action={enregistrerNouveauMotDePasse} submitLabel="Enregistrer le mot de passe" className="g-form" submitClassName="btn-hero-primary form-submit">
                  <Field label="Nouveau mot de passe (8 caractères minimum)" name="mot_de_passe" type="password" required autoComplete="new-password" />
                  <Field label="Confirmez le mot de passe" name="confirmation" type="password" required autoComplete="new-password" />
                </ActionForm>
                <p className="auth-small">
                  <ShieldCheck size={15} />
                  <span>Ensuite, connectez-vous avec votre e-mail (ou votre pseudo) et ce nouveau mot de passe.</span>
                </p>
              </>
            ) : (
              <>
                <h2><KeyRound size={22} /> Lien expiré</h2>
                <p>Ce lien n&#39;est plus valable (il ne sert qu&#39;une fois, pendant une heure).</p>
                <p><Link href="/mot-de-passe-oublie" className="btn-hero-primary">Recevoir un nouveau lien</Link></p>
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
