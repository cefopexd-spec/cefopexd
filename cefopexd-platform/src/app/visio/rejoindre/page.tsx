import { redirect } from "next/navigation";
import { Hash, MonitorSmartphone } from "lucide-react";
import { getSession } from "@/lib/session";
import ActionForm from "@/components/forms/ActionForm";
import { rejoindreParCode } from "../actions";
import OuvrirDansApp from "./OuvrirDansApp";

export const metadata = { title: "Rejoindre une réunion" };
type Props = { searchParams: Promise<{ code?: string }> };

/* =============================================
   CEFOPEXD LIVE — REJOINDRE AVEC UN CODE OU UN LIEN
   ============================================= */
export default async function RejoindrePage({ searchParams }: Props) {
  const { code } = await searchParams;
  const propre = (code ?? "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 11);
  // Lien d'invitation avec un code valide : on entre directement dans la salle, sans rien ressaisir
  if (propre.replace(/-/g, "").length === 9) {
    const { supabase } = await getSession();
    const { data: id } = await supabase.rpc("session_par_code", { p_code: propre });
    if (id) redirect(`/classe/${id}/salle`);
  }
  return (
    <div className="lv-page lv-etroit">
      <section className="lv-panneau">
        <h1><Hash size={22} /> Rejoindre une réunion</h1>
        <p>{propre ? "Ce code ne correspond à aucune réunion en cours. Vérifiez-le auprès de l'organisateur." : "Saisissez le code à 9 lettres reçu de l'organisateur, ou collez le lien d'invitation."}</p>
        <ActionForm action={rejoindreParCode} submitLabel="Rejoindre la réunion" className="lv-form" submitClassName="lv-btn-principal lv-btn-grand">
          <div className="lv-champ-code lv-champ-code-grand">
            <Hash size={22} />
            <input name="code" defaultValue={propre} placeholder="kmb-rtx-quz" autoComplete="off" autoCapitalize="none" spellCheck={false} required autoFocus aria-label="Code de la réunion" />
          </div>
        </ActionForm>
        {propre && <OuvrirDansApp code={propre} />}
        <p className="lv-astuce"><MonitorSmartphone size={16} /> Sans compte ? Vous pouvez entrer dans les réunions ouvertes au public en indiquant simplement votre nom.</p>
      </section>
    </div>
  );
}
