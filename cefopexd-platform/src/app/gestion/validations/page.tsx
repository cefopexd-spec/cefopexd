import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, UserCheck, UserX, Zap } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { requireGestion } from "@/lib/session";
import { categorieAdhesionLabel, dateHeure, roleLabel } from "@/lib/roles";
import { validerMembre } from "./actions";

export const metadata: Metadata = { title: "Validation des comptes" };

type Compte = {
  id: string; prenom: string | null; nom: string | null; pseudo: string; email: string; telephone: string | null; role: string; statut: string;
  categorie_membre: string | null; fonction: string | null; organisation: string | null; acces_demande: string | null; created_at: string; circuit: "rapide" | "dg";
};

/* =============================================
   VALIDATION DES COMPTES
   - Circuit rapide (secrétariat, webmaster) : visiteurs, candidats, membres, parents
   - Circuit Direction : apprenants, personnel, professeurs, administration, accès demandés
   ============================================= */
export default async function ValidationsPage() {
  const { supabase, role } = await requireGestion("validations");
  const { data, error } = await supabase.rpc("comptes_a_valider");
  const comptes = (data ?? []) as Compte[];
  const rapides = comptes.filter((c) => c.circuit === "rapide" && c.statut === "en_attente");
  const direction = comptes.filter((c) => c.circuit === "dg");
  const nom = (c: Compte) => [c.prenom, c.nom].filter(Boolean).join(" ") || c.pseudo;
  const estDG = role === "dg";

  return (
    <>
      <div className="g-page-head">
        <h1>Validation des comptes</h1>
        <p>Pour ne pas faire attendre les nouveaux inscrits, le secrétariat et le webmaster valident directement les comptes des visiteurs, candidats, membres et parents. Les comptes des apprenants, du personnel, des professeurs et de l&#39;administration sont validés par le Directeur Général.</p>
      </div>
      {error && <div className="form-error" role="alert">{error.message}</div>}
      <div className="g-stats">
        <div className="g-stat"><strong>{rapides.length}</strong><span>À valider par le secrétariat</span></div>
        <div className="g-stat"><strong>{direction.length}</strong><span>Soumis au Directeur Général</span></div>
      </div>

      <section className="g-card">
        <h2 className="form-section-title"><Zap size={18} /> Validation rapide · membres et visiteurs</h2>
        {rapides.length === 0 ? <p className="g-empty">Aucun compte en attente.</p> : (
          <table className="g-table">
            <thead><tr><th>Personne</th><th>Profil</th><th>Inscrit le</th><th /></tr></thead>
            <tbody>
              {rapides.map((c) => (
                <tr key={c.id}>
                  <td><strong>{nom(c)}</strong><br /><small className="g-muted">{c.email}{c.telephone ? ` · ${c.telephone}` : ""}</small></td>
                  <td>{roleLabel(c.role)}{c.categorie_membre ? ` · ${categorieAdhesionLabel(c.categorie_membre)}` : ""}{c.fonction ? <><br /><small className="g-muted">{c.fonction}{c.organisation ? ` — ${c.organisation}` : ""}</small></> : null}</td>
                  <td>{dateHeure(c.created_at)}</td>
                  <td>
                    <div className="g-actions">
                      <ActionForm action={validerMembre} submitLabel="Valider" className="g-inline-action" submitClassName="btn-hero-primary btn-sm">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="valide" /><UserCheck size={14} />
                      </ActionForm>
                      <ActionForm action={validerMembre} submitLabel="Refuser" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="refuse" /><UserX size={14} />
                      </ActionForm>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="g-card">
        <h2 className="form-section-title"><ShieldCheck size={18} /> Soumis au Directeur Général · apprenants, personnel, administration</h2>
        {direction.length === 0 ? <p className="g-empty">Aucune demande en attente de la Direction.</p> : (
          <table className="g-table">
            <thead><tr><th>Personne</th><th>Compte</th><th>Accès demandé</th><th>Depuis le</th></tr></thead>
            <tbody>
              {direction.map((c) => (
                <tr key={c.id}>
                  <td><strong>{nom(c)}</strong><br /><small className="g-muted">{c.email}</small></td>
                  <td>{roleLabel(c.role)}</td>
                  <td>{c.acces_demande ? roleLabel(c.acces_demande) : "—"}</td>
                  <td>{dateHeure(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="field-hint">{estDG
          ? <>Validez ces comptes et attribuez les postes dans <Link href="/gestion/comptes?filtre=attente">Comptes & rôles</Link>.</>
          : "Ces demandes sont transmises au Directeur Général, seul habilité à les valider."}</p>
      </section>
    </>
  );
}
