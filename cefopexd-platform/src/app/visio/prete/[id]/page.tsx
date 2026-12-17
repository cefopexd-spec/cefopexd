import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Video } from "lucide-react";
import { getSession } from "@/lib/session";
import { PartagerLien } from "@/app/classe/[id]/Outils";
import { ACCES_SESSION } from "@/lib/roles";

export const metadata = { title: "Réunion prête" };
type Props = { params: Promise<{ id: string }> };

/* =============================================
   CEFOPEXD LIVE — LA RÉUNION EST PRÊTE : code, lien, démarrage
   ============================================= */
export default async function ReunionPrete({ params }: Props) {
  const { id } = await params;
  const { supabase } = await getSession();
  const { data: s } = await supabase.from("sessions_live").select("id, titre, code, acces").eq("id", id).maybeSingle();
  if (!s) notFound();
  return (
    <div className="lv-page lv-etroit">
      <section className="lv-panneau lv-prete">
        <CheckCircle2 size={44} className="lv-prete-ico" />
        <h1>Votre réunion est prête</h1>
        <p className="lv-prete-titre">{s.titre}</p>
        <div className="lv-code-grand"><span>Code de la réunion</span><strong>{s.code}</strong></div>
        <p className="lv-vide">{ACCES_SESSION[s.acces]}. Partagez le code ou le lien : on rejoint depuis le site ou depuis l&#39;application CeFoPExD Live.</p>
        <PartagerLien chemin={`/visio/rejoindre?code=${s.code}`} titre={s.titre} />
        <Link href={`/classe/${s.id}/salle`} className="lv-btn-principal lv-btn-grand"><Video size={20} /> Démarrer la réunion</Link>
        <Link href={`/classe/${s.id}`} className="lv-lien-suite">Ajouter des supports ou des invités →</Link>
      </section>
    </div>
  );
}
