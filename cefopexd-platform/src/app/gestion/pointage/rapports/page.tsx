import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { roleLabel, serviceParDefaut } from "@/lib/roles";
import PrintButton from "@/components/PrintButton";
import Onglets from "../Onglets";
import EnteteImpression from "@/components/EnteteImpression";

export const metadata: Metadata = { title: "Rapports de pointage" };

type Props = { searchParams: Promise<{ debut?: string; fin?: string; cat?: string }> };
export type Bilan = {
  personne_id: string; categorie: string; nom: string | null; prenom: string | null; matricule: string | null; role: string;
  service: string | null; filiere: string | null; departement: string | null; jours_ouvres: number; presents: number; retards: number;
  minutes_retard: number; absences: number; permissions: number; departs_anticipes: number; minutes_travail: number;
};
const duree = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;

/* =============================================
   RAPPORTS : bilan par personne sur une période (assiduité, retards, absences)
   ============================================= */
export default async function RapportsPointagePage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, role } = await requireGestion("pointage");
  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const debut = p.debut || `${aujourdhui.slice(0, 8)}01`;
  const fin = p.fin || aujourdhui;
  const cat = p.cat === "apprenant" ? "apprenant" : "personnel";
  const { data, error } = await supabase.rpc("bilan_pointage", { p_debut: debut, p_fin: fin, p_categorie: cat });
  const lignes = (data ?? []) as Bilan[];
  const somme = (k: keyof Bilan) => lignes.reduce((s, l) => s + Number(l[k] ?? 0), 0);
  const ouvres = somme("jours_ouvres");
  const assiduite = ouvres ? Math.round(((somme("presents") + somme("permissions")) / ouvres) * 100) : 0;
  const pire = [...lignes].sort((a, b) => b.minutes_retard - a.minutes_retard).filter((l) => l.retards > 0).slice(0, 5);
  const absents = [...lignes].sort((a, b) => b.absences - a.absences).filter((l) => l.absences > 0).slice(0, 5);

  return (
    <>
      <EnteteImpression titre="Rapport de pointage" detail={`Du ${new Date(debut).toLocaleDateString("fr-FR")} au ${new Date(fin).toLocaleDateString("fr-FR")}`} />
      <div className="g-page-head">
        <h1>Rapports de pointage</h1>
        <p>Bilan de chaque personne sur la période choisie (92 jours au plus). Exportez-le pour la paie, les conseils de classe ou les archives.</p>
      </div>
      <Onglets actif="rapports" gestion={role === "dg" || role === "admin"} />

      <form className="g-search no-print">
        <select name="cat" defaultValue={cat}>
          <option value="personnel">Personnel</option>
          <option value="apprenant">Apprenants</option>
        </select>
        <label className="g-inline">Du <input type="date" name="debut" defaultValue={debut} /></label>
        <label className="g-inline">au <input type="date" name="fin" defaultValue={fin} max={aujourdhui} /></label>
        <button type="submit" className="btn-hero-primary btn-sm">Afficher</button>
        <a href={`/gestion/pointage/export?debut=${debut}&fin=${fin}&cat=${cat}`} className="btn-hero-ghost btn-sm"><Download size={15} /> Export Excel (CSV)</a>
        <PrintButton />
      </form>
      {error && <div className="form-error" role="alert">{error.message}</div>}

      <div className="g-stats">
        <div className="g-stat"><strong>{assiduite}%</strong><span>Assiduité globale</span></div>
        <div className="g-stat is-late"><strong>{somme("retards")}</strong><span>Retards ({duree(somme("minutes_retard"))})</span></div>
        <div className="g-stat is-ko"><strong>{somme("absences")}</strong><span>Absences non justifiées</span></div>
        <div className="g-stat is-progress"><strong>{somme("permissions")}</strong><span>Jours de permission</span></div>
        <div className="g-stat"><strong>{somme("departs_anticipes")}</strong><span>Départs anticipés</span></div>
      </div>

      <div className="g-grid-2">
        <section className="g-card">
          <div className="g-card-head"><h2>Retards les plus importants</h2></div>
          {pire.length === 0 ? <p className="g-empty">Aucun retard sur la période.</p> : (
            <ul className="g-todo">{pire.map((l) => <li key={l.personne_id}><span><span className="g-count is-hot">{l.retards}</span> {l.nom} {l.prenom} — {duree(l.minutes_retard)} cumulées</span></li>)}</ul>
          )}
        </section>
        <section className="g-card">
          <div className="g-card-head"><h2>Absences les plus nombreuses</h2></div>
          {absents.length === 0 ? <p className="g-empty">Aucune absence non justifiée.</p> : (
            <ul className="g-todo">{absents.map((l) => <li key={l.personne_id}><span><span className="g-count is-hot">{l.absences}</span> {l.nom} {l.prenom}</span></li>)}</ul>
          )}
        </section>
      </div>

      <section className="g-card">
        <div className="g-card-head"><h2>Détail par personne ({lignes.length})</h2><span className="g-detail">Du {new Date(debut).toLocaleDateString("fr-FR")} au {new Date(fin).toLocaleDateString("fr-FR")}</span></div>
        <div className="g-table-wrap">
          <table className="g-table g-table-compact">
            <thead>
              <tr><th>Nom</th><th>{cat === "personnel" ? "Service" : "Filière"}</th><th>Jours ouvrés</th><th>Présences</th><th>Retards</th><th>Minutes de retard</th><th>Absences</th><th>Permissions</th><th>Départs anticipés</th><th>Temps de présence</th><th>Assiduité</th></tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const a = l.jours_ouvres ? Math.round(((l.presents + l.permissions) / l.jours_ouvres) * 100) : 0;
                return (
                  <tr key={l.personne_id}>
                    <td><strong>{l.nom} {l.prenom}</strong><br /><small>{cat === "personnel" ? roleLabel(l.role) : l.matricule}</small></td>
                    <td>{cat === "personnel" ? l.service || serviceParDefaut(l.role) : l.filiere}</td>
                    <td>{l.jours_ouvres}</td><td>{l.presents}</td><td>{l.retards}</td><td>{l.minutes_retard}</td>
                    <td>{l.absences}</td><td>{l.permissions}</td><td>{l.departs_anticipes}</td><td>{duree(l.minutes_travail)}</td>
                    <td><span className={`g-status ${a >= 90 ? "is-ok" : a >= 75 ? "is-late" : "is-ko"}`}>{a}%</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
