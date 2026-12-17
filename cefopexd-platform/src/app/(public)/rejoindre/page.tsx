import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Briefcase, CalendarDays, ClipboardList, FileCheck2, GraduationCap, Handshake, LogIn, MessagesSquare, Mic, MonitorPlay, Presentation, Users, ShieldCheck } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Rejoindre le CeFoPExD",
  description: "Étudiants : pré-inscription en ligne. Personnel, professeurs, intervenants et partenaires : adhésion simple à la plateforme.",
};

type Props = { searchParams: Promise<{ next?: string }> };

/* =============================================
   REJOINDRE LE CeFoPExD : deux parcours
   - Étudiant : pré-inscription → dossier validé → inscription définitive
   - Membre : adhésion simple → espace immédiat
   ============================================= */
export default async function RejoindrePage({ searchParams }: Props) {
  const { next } = await searchParams;
  const { user, profil } = await getSession();
  const connecteIncomplet = !!user && !profil?.profil_complet;
  const lienEtudiant = connecteIncomplet ? "/mon-compte/completer?next=/inscription/formulaire" : "/inscription/formulaire";
  const suite = next && next.startsWith("/") && !next.startsWith("//") ? next : null;

  return (
    <>
      <PageHeader
        title="Rejoindre le CeFoPExD"
        intro="Choisissez votre parcours : les futurs étudiants déposent une pré-inscription ; le personnel, les professeurs et tous les autres membres créent simplement leur espace."
        crumbs={[{ label: "Rejoindre" }]}
      />
      <section className="section">
        <div className="container">
          {connecteIncomplet && (
            <p className="form-notice rj-notice">
              <BadgeCheck size={20} />
              <span>Votre compte est créé{user?.email ? ` (${user.email})` : ""}. Il ne reste qu&#39;à choisir votre parcours pour ouvrir votre espace.</span>
            </p>
          )}
          <div className="rj-grid">
            <article className="rj-card is-etudiant">
              <span className="rj-ico"><GraduationCap size={28} /></span>
              <span className="rj-kicker">Je veux me former</span>
              <h2>Étudiant / futur apprenant</h2>
              <p>Inscription aux filières et formations du centre. Votre dossier est étudié par l&#39;équipe d&#39;admission avant l&#39;inscription définitive.</p>
              <ol className="rj-etapes">
                <li><ClipboardList size={16} /> Pré-inscription en ligne</li>
                <li><FileCheck2 size={16} /> Étude du dossier et pièces</li>
                <li><BadgeCheck size={16} /> Inscription définitive et matricule</li>
              </ol>
              <p className="rj-validation"><ShieldCheck size={15} /> Validation : secrétariat, puis Directeur Général</p>
              <Link href={lienEtudiant} className="btn-hero-red rj-btn">Commencer ma pré-inscription <ArrowRight size={17} /></Link>
            </article>

            <article className="rj-card is-membre">
              <span className="rj-ico"><Users size={28} /></span>
              <span className="rj-kicker">Je rejoins la communauté</span>
              <h2>Personnel, professeur & autres membres</h2>
              <p>Une inscription simple : nom, prénom, votre activité et votre e-mail. Votre espace personnel est ouvert immédiatement.</p>
              <ul className="rj-publics">
                <li><Briefcase size={15} /> Personnel du centre</li>
                <li><Presentation size={15} /> Professeurs & formateurs</li>
                <li><Mic size={15} /> Intervenants & conférenciers</li>
                <li><Handshake size={15} /> Partenaires & entreprises</li>
                <li><CalendarDays size={15} /> Participants aux événements</li>
              </ul>
              <p className="rj-validation"><ShieldCheck size={15} /> Validation rapide par le secrétariat · personnel et professeurs confirmés par le Directeur Général</p>
              <Link href="/adhesion" className="btn-hero-primary rj-btn">Créer mon espace membre <ArrowRight size={17} /></Link>
            </article>
          </div>

          <div className="rj-inclus">
            <div><MessagesSquare size={20} /><span>Messagerie & appels</span></div>
            <div><MonitorPlay size={20} /><span>Cours en ligne & visioconférences</span></div>
            <div><CalendarDays size={20} /><span>Colloques, programmes & événements</span></div>
          </div>

          {!user && (
            <p className="rj-connexion"><LogIn size={16} /> Vous avez déjà un compte ? <Link href={`/connexion${suite ? `?next=${encodeURIComponent(suite)}` : ""}`}>Connectez-vous</Link></p>
          )}
        </div>
      </section>
    </>
  );
}
