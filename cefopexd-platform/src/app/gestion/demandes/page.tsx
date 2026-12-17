import type { Metadata } from "next";
import Link from "next/link";
import ActionForm from "@/components/forms/ActionForm";
import { TextAreaField } from "@/components/forms/SupabaseForm";
import { requireGestion, nomComplet } from "@/lib/session";
import { TYPES_DEMANDE, dateHeure, roleLabel } from "@/lib/roles";
import { FileText } from "lucide-react";
import { traiterDemande } from "../actions";

export const metadata: Metadata = { title: "Permissions & retards" };

type Props = { searchParams: Promise<{ statut?: string; moi?: string }> };
type Demande = {
  id: string; type: string; date_debut: string; date_fin: string | null; heure: string | null; motif: string; statut: string;
  reponse: string | null; traite_le: string | null; created_at: string; circuit: string | null;
  demandeur: { prenom: string | null; nom: string | null; pseudo: string; role: string } | null;
  traiteur: { prenom: string | null; nom: string | null; pseudo: string } | null;
  apprenants: { id: string; prenom: string; nom: string; matricule: string } | null;
};
const CIRCUITS: Record<string, string> = { pedagogique: "Directeur des études", rh: "Ressources humaines", dg: "Directeur Général" };
const STATUTS: Record<string, [string, string]> = { soumise: ["À traiter", "is-pending"], approuvee: ["Acceptée", "is-ok"], refusee: ["Refusée", "is-ko"] };

/* =============================================
   DEMANDES DE PERMISSION, D'ABSENCE OU DE RETARD
   Déposées par les parents et apprenants ; traitées par le secrétariat,
   le DG est notifié et peut revoir la décision.
   ============================================= */
export default async function DemandesPage({ searchParams }: Props) {
  const { statut = "soumise", moi } = await searchParams;
  const { supabase, role } = await requireGestion("demandes");
  const { data: rh } = await supabase.rpc("est_responsable_rh");
  // Chaque demande suit la hiérarchie : apprenants → Directeur des études ; personnel → RH ; responsables → DG
  const peutDecider = (circuit: string | null) =>
    role === "dg" || (circuit === "pedagogique" && role === "pedagogique") || (circuit === "rh" && !!rh);
  const mesCircuits = role === "dg" ? ["pedagogique", "rh", "dg"] : [role === "pedagogique" ? "pedagogique" : "", rh ? "rh" : ""].filter(Boolean);
  let requete = supabase
    .from("demandes")
    .select("*, demandeur:profils!demandes_demandeur_id_fkey(prenom, nom, pseudo, role), traiteur:profils!demandes_traite_par_fkey(prenom, nom, pseudo), apprenants(id, prenom, nom, matricule)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (statut) requete = requete.eq("statut", statut);
  if (moi && mesCircuits.length) requete = requete.in("circuit", mesCircuits);
  const { data } = await requete;
  const demandes = (data ?? []) as unknown as Demande[];
  const { data: pieces } = demandes.length
    ? await supabase.from("documents").select("id, demande_id, nom_fichier").in("demande_id", demandes.map((d) => d.id))
    : { data: [] };
  const justificatifs = new Map<string, { id: string; nom_fichier: string | null }[]>();
  for (const p of pieces ?? []) justificatifs.set(p.demande_id as string, [...(justificatifs.get(p.demande_id as string) ?? []), p]);

  return (
    <>
      <div className="g-page-head">
        <h1>Permissions, absences & retards</h1>
        <p>Fiches de permission, d&#39;absence, de retard, de congé ou de mission, avec leur justificatif. Chacune est validée selon la hiérarchie : <b>apprenants</b> → Directeur des études · <b>personnel et professeurs</b> → responsable des ressources humaines · <b>responsables et direction</b> → Directeur Général. Une demande acceptée est reportée dans le pointage et les présences, et figure dans le rapport du soir du DG.</p>
      </div>
      <div className="g-tabs">
        {[["soumise", "À traiter"], ["approuvee", "Acceptées"], ["refusee", "Refusées"], ["", "Toutes"]].map(([v, l]) => (
          <Link key={v} href={`/gestion/demandes?statut=${v}${moi ? "&moi=1" : ""}`} className={statut === v ? "is-active" : ""}>{l}</Link>
        ))}
        {mesCircuits.length > 0 && (
          <Link href={`/gestion/demandes?statut=${statut}${moi ? "" : "&moi=1"}`} className={moi ? "is-active" : ""}>{moi ? "✓ " : ""}À valider par moi</Link>
        )}
      </div>
      <div className="g-list">
        {demandes.length === 0 && <p className="g-empty">Aucune demande.</p>}
        {demandes.map((d) => {
          const [label, classe] = STATUTS[d.statut] ?? STATUTS.soumise;
          return (
            <details key={d.id} className="g-card g-account" open={d.statut === "soumise"}>
              <summary>
                <div>
                  <strong>{TYPES_DEMANDE[d.type] ?? d.type} — {d.apprenants ? `${d.apprenants.prenom} ${d.apprenants.nom}` : nomComplet(d.demandeur)}</strong>
                  <span>
                    Du {new Date(d.date_debut).toLocaleDateString("fr-FR")}{d.date_fin && d.date_fin !== d.date_debut ? ` au ${new Date(d.date_fin).toLocaleDateString("fr-FR")}` : ""}
                    {d.heure ? ` à ${d.heure.slice(0, 5)}` : ""} · envoyée le {dateHeure(d.created_at)} par {nomComplet(d.demandeur)}{d.demandeur ? ` (${roleLabel(d.demandeur.role)})` : ""}
                    {d.circuit && <> · <b>Validation : {CIRCUITS[d.circuit]}</b></>}
                  </span>
                </div>
                <span className={`statut ${classe}`}>{label}</span>
              </summary>
              <p className="g-motif"><strong>Motif :</strong> {d.motif}</p>
              {(justificatifs.get(d.id) ?? []).length > 0 ? (
                <p className="g-justificatifs">
                  {(justificatifs.get(d.id) ?? []).map((j) => (
                    <a key={j.id} href={`/fichier/${j.id}?voir=1`} target="_blank" rel="noopener" className="btn-hero-ghost btn-sm"><FileText size={14} /> Justificatif : {j.nom_fichier ?? "document"}</a>
                  ))}
                </p>
              ) : <p className="field-hint">Aucun justificatif joint.</p>}
              {d.apprenants && <p className="field-hint">Apprenant : <Link href={`/gestion/apprenants/${d.apprenants.id}`}>{d.apprenants.matricule}</Link></p>}
              {d.traite_le && (
                <p className="g-validation">
                  {label} le {dateHeure(d.traite_le)} par {nomComplet(d.traiteur)}{d.reponse ? ` — « ${d.reponse} »` : ""}
                </p>
              )}
              {!peutDecider(d.circuit) && d.statut === "soumise" && (
                <p className="field-hint">En attente de la décision : {CIRCUITS[d.circuit ?? "dg"]}.</p>
              )}
              {peutDecider(d.circuit) && (
                <ActionForm action={traiterDemande} submitLabel={d.statut === "soumise" ? "Enregistrer la décision" : "Modifier la décision"} className="g-form" submitClassName="btn-hero-primary btn-sm">
                  <input type="hidden" name="id" value={d.id} />
                  <div className="g-checks">
                    <label><input type="radio" name="decision" value="approuvee" defaultChecked={d.statut === "approuvee"} required /> Accepter</label>
                    <label><input type="radio" name="decision" value="refusee" defaultChecked={d.statut === "refusee"} /> Refuser</label>
                  </div>
                  <TextAreaField label="Réponse à la famille (facultatif)" name="reponse" defaultValue={d.reponse ?? ""} rows={2} />
                </ActionForm>
              )}
            </details>
          );
        })}
      </div>
    </>
  );
}
