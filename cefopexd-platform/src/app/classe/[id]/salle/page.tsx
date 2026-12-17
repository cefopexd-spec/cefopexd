import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LogIn, Lock, UserPlus } from "lucide-react";
import Salle from "@/components/visio/Salle";
import { adminClient } from "@/lib/supabase/admin";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { LogoCefoLive } from "@/components/marques/Logos";

export const metadata = { title: "Salle en direct" };

type Props = { params: Promise<{ id: string }> };

/* =============================================
   SALLE EN DIRECT D'UNE SESSION (plein écran)
   Les invités sans compte peuvent entrer dans une session publique.
   ============================================= */
export default async function SalleSessionPage({ params }: Props) {
  const { id } = await params;
  const { supabase, user, profil } = await getSession();
  const { data: s } = await supabase.from("sessions_live").select("id, titre, acces, code, protege, invites_coordonnees, jours_semaine, repetition_fin").eq("id", id).maybeSingle();
  if (!s) {
    // Réunion réservée aux membres ou au personnel : on explique clairement comment entrer
    const { data: r } = await (adminClient() ?? supabase).from("sessions_live").select("titre, acces, statut").eq("id", id).maybeSingle();
    if (!r || r.statut === "annulee") notFound();
    const suite = encodeURIComponent(`/classe/${id}/salle`);
    return (
      <div className="vz-page">
        <div className="vz-etat">
          <LogoCefoLive taille={56} />
          <h1>{r.titre}</h1>
          <p><Lock size={15} style={{ verticalAlign: "-2px" }} /> {r.acces === "personnel"
            ? "Cette réunion est réservée au personnel du CeFoPExD. Connectez-vous avec votre compte pour entrer."
            : "Cette réunion est réservée aux membres du CeFoPExD (comptes validés par le centre). Connectez-vous pour entrer. Vous n'avez pas de compte ? Demandez à l'organisateur d'ouvrir la réunion aux invités : vous entrerez alors avec votre seul nom."}</p>
          <div className="g-actions">
            {user
              ? <p>Votre compte n&#39;a pas encore accès à cette réunion : il doit être validé par le centre, ou l&#39;organisateur doit vous inviter.</p>
              : <>
                  <Link href={`/connexion?next=${suite}`} className="btn-hero-primary btn-sm"><LogIn size={16} /> Se connecter</Link>
                  {r.acces !== "personnel" && <Link href={`/adhesion?next=${suite}`} className="btn-hero-ghost btn-sm"><UserPlus size={16} /> Créer mon compte</Link>}
                </>}
          </div>
        </div>
      </div>
    );
  }
  const membre = !!user && !!roleActif(profil);
  if (user && !profil?.profil_complet) redirect(`/mon-compte/completer?next=/classe/${id}/salle`);
  const { data: acces } = await supabase.rpc("acces_session", { p_session: s.id });

  return (
    <div className="vz-page">
      <Salle infos={{ mode: "session", id: s.id, titre: s.titre, nom: membre ? nomComplet(profil) || profil!.pseudo : "", membre, retour: `/classe/${s.id}`,
        code: s.code, publique: s.acces === "public", protege: !!s.protege, coordonnees: s.invites_coordonnees !== false, animateur: acces === "animateur", repetee: (s.jours_semaine?.length ?? 0) > 0 && !!s.repetition_fin }} />
    </div>
  );
}
