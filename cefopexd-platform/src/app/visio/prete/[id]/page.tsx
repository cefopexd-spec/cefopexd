import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Video } from "lucide-react";
import { getSession } from "@/lib/session";
import { PartagerLien } from "@/app/classe/[id]/Outils";
import { ACCES_SESSION, PUBLICS_LIVE } from "@/lib/roles";
import HeureLocale from "@/components/HeureLocale";
import { texteDuree, texteRepetition } from "@/lib/recurrence";

export const metadata = { title: "Réunion prête" };
type Props = { params: Promise<{ id: string }> };

/* =============================================
   CEFOPEXD LIVE — LA RÉUNION EST PRÊTE : code, lien, démarrage
   ============================================= */
export default async function ReunionPrete({ params }: Props) {
  const { id } = await params;
  const { supabase } = await getSession();
  const { data: s } = await supabase.from("sessions_live").select("id, titre, code, acces, publics, debut, duree_min, theme, lieu, jours_semaine, repetition_fin, protege").eq("id", id).maybeSingle();
  if (!s) notFound();
  return (
    <div className="lv-page lv-etroit">
      <section className="lv-panneau lv-prete">
        <CheckCircle2 size={44} className="lv-prete-ico" />
        <h1>Votre lien est prêt</h1>
        <p className="lv-prete-titre">{s.titre}</p>
        <ul className="lv-prete-infos">
          <li><strong>Quand :</strong> <HeureLocale iso={s.debut} format="complet" avecLome /> · {texteDuree(s.duree_min)}</li>
          {texteRepetition(s) && <li><strong>Répétition :</strong> {texteRepetition(s)}</li>}
          {s.theme && <li><strong>Thème :</strong> {s.theme}</li>}
          {s.lieu && <li><strong>Lieu :</strong> {s.lieu}</li>}
          {(s.publics ?? []).length > 0 && <li><strong>Prévenus dans leur espace :</strong> {PUBLICS_LIVE.filter((x) => s.publics.includes(x.value)).map((x) => x.label).join(", ")}</li>}
          {s.protege && <li><strong>Protégée :</strong> communiquez le mot de passe aux participants.</li>}
        </ul>
        <div className="lv-code-grand"><span>Code de la réunion</span><strong>{s.code}</strong></div>
        <p className="lv-vide">{ACCES_SESSION[s.acces]}. Partagez le code ou le lien : on rejoint depuis le site ou depuis l&#39;application CeFoPExD Live.</p>
        <PartagerLien chemin={`/visio/rejoindre?code=${s.code}`} titre={s.titre} code={s.code}
          infos={[`Le ${new Date(s.debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" })} (heure de Lomé) · ${texteDuree(s.duree_min)}`, texteRepetition(s) ? `Répétition : ${texteRepetition(s)}` : "", s.theme ? `Thème : ${s.theme}` : "", s.lieu ? `Lieu : ${s.lieu}` : ""].filter(Boolean).join("\n")} />
        <Link href={`/classe/${s.id}/salle`} className="lv-btn-principal lv-btn-grand"><Video size={20} /> Ouvrir la salle maintenant</Link>
        <Link href={`/classe/${s.id}`} className="lv-lien-suite">Ajouter des supports ou des invités →</Link>
      </section>
    </div>
  );
}
