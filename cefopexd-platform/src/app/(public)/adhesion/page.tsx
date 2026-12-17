import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, GraduationCap, MessagesSquare, MonitorPlay, ShieldCheck, UserRoundCheck } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { getSession } from "@/lib/session";
import FormAdhesion from "./FormAdhesion";

export const metadata: Metadata = {
  title: "Devenir membre",
  description: "Personnel, professeurs, intervenants, partenaires et participants : créez votre espace sur la plateforme du CeFoPExD.",
};

/* =============================================
   ADHÉSION SIMPLE — personnel, professeurs, intervenants, partenaires,
   participants aux cours, colloques, programmes et événements.
   (Les étudiants passent par la pré-inscription.)
   ============================================= */
export default async function AdhesionPage() {
  const { user, profil } = await getSession();
  // Compte déjà doté d'un poste, d'un dossier étudiant ou d'une adhésion : direction l'espace
  if (profil && (!["visiteur", "membre"].includes(profil.role) || (profil.role === "membre" && profil.profil_complet))) {
    redirect("/mon-espace");
  }

  return (
    <>
      <PageHeader
        title="Devenir membre de la plateforme"
        intro="Personnel, professeurs, intervenants, partenaires, participants : une inscription simple pour obtenir votre espace personnel, la messagerie, les cours en ligne et les événements du centre."
        crumbs={[{ label: "Rejoindre", href: "/rejoindre" }, { label: "Devenir membre" }]}
      />
      <section className="section">
        <div className="container form-layout">
          <div style={{ minWidth: 0 }}>
            <FormAdhesion
              connecte={!!user}
              defauts={{ nom: profil?.nom, prenom: profil?.prenom, telephone: profil?.telephone, email: user?.email }}
            />
          </div>
          <aside className="form-aside">
            <h2 className="block-title">Votre espace membre</h2>
            <ul className="adh-avantages">
              <li><MessagesSquare size={18} /><div><strong>Messagerie</strong><span>Écrivez au centre, aux professeurs et aux autres membres ; appels audio et vidéo.</span></div></li>
              <li><MonitorPlay size={18} /><div><strong>Cours en ligne & directs</strong><span>Rejoignez les cours ouverts, colloques et visioconférences.</span></div></li>
              <li><CalendarDays size={18} /><div><strong>Événements & programmes</strong><span>Participez aux activités, séminaires et projets du CeFoPExD.</span></div></li>
              <li><ShieldCheck size={18} /><div><strong>Personnel & professeurs</strong><span>La Direction confirme votre poste puis ouvre vos rubriques de gestion.</span></div></li>
            </ul>
            <div className="aside-box adh-etudiant">
              <GraduationCap size={18} />
              <div>
                <strong>Vous voulez vous former ?</strong>
                <span>Les futurs étudiants passent par la <Link href="/inscription/formulaire">pré-inscription</Link> : votre dossier est étudié avant l&#39;inscription définitive.</span>
              </div>
            </div>
            <div className="aside-box">
              <UserRoundCheck size={18} />
              <div><strong>Déjà un compte ?</strong><span><Link href="/connexion?next=/mon-espace">Connectez-vous</Link> pour retrouver votre espace.</span></div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
