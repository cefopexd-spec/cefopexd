import { notFound, redirect } from "next/navigation";
import Salle from "@/components/visio/Salle";
import { getSession, nomComplet, roleActif } from "@/lib/session";

export const metadata = { title: "Salle en direct" };

type Props = { params: Promise<{ id: string }> };

/* =============================================
   SALLE EN DIRECT D'UNE SESSION (plein écran)
   Les invités sans compte peuvent entrer dans une session publique.
   ============================================= */
export default async function SalleSessionPage({ params }: Props) {
  const { id } = await params;
  const { supabase, user, profil } = await getSession();
  const { data: s } = await supabase.from("sessions_live").select("id, titre, acces, code, protege, invites_coordonnees").eq("id", id).maybeSingle();
  if (!s) {
    if (!user) redirect(`/connexion?next=/classe/${id}/salle`);
    notFound();
  }
  const membre = !!user && !!roleActif(profil);
  if (user && !profil?.profil_complet) redirect(`/mon-compte/completer?next=/classe/${id}/salle`);
  const { data: acces } = await supabase.rpc("acces_session", { p_session: s.id });

  return (
    <div className="vz-page">
      <Salle infos={{ mode: "session", id: s.id, titre: s.titre, nom: membre ? nomComplet(profil) || profil!.pseudo : "", membre, retour: `/classe/${s.id}`,
        code: s.code, publique: s.acces === "public", protege: !!s.protege, coordonnees: s.invites_coordonnees !== false, animateur: acces === "animateur" }} />
    </div>
  );
}
