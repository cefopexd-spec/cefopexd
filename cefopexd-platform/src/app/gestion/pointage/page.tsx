import type { Metadata } from "next";
import Link from "next/link";
import ActionForm from "@/components/forms/ActionForm";
import RafraichirEnDirect from "@/components/RafraichirEnDirect";
import { requireGestion } from "@/lib/session";
import { STATUTS_POINTAGE, roleLabel, serviceParDefaut } from "@/lib/roles";
import Onglets from "./Onglets";
import { saisirPointage } from "./actions";

export const metadata: Metadata = { title: "Pointage & contrôle" };

type Props = { searchParams: Promise<{ jour?: string; cat?: string; statut?: string; groupe?: string; q?: string }> };
export type LigneStatut = {
  personne_id: string; categorie: "personnel" | "apprenant"; profil_id: string | null; apprenant_id: string | null;
  nom: string | null; prenom: string | null; matricule: string | null; role: string; service: string | null;
  filiere_id: string | null; filiere: string | null; departement: string | null; jour: string;
  arrivee: string | null; depart: string | null; heure_prevue: string | null; retard_min: number; depart_anticipe: boolean;
  methode: string | null; statut: string; motif: string | null; pointage_id: string | null;
};

const hm = (d: string | null) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "");
export const groupeDe = (l: LigneStatut) =>
  l.categorie === "personnel" ? l.service || serviceParDefaut(l.role) : `${l.departement ?? "Sans département"} · ${l.filiere ?? "Sans filière"}`;

/* =============================================
   POINTAGE — tableau de contrôle du jour (en direct)
   ============================================= */
export default async function PointagePage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, role } = await requireGestion("pointage");
  const gestion = role === "dg" || role === "admin";
  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const jour = p.jour || aujourdhui;
  const cat = p.cat === "apprenant" ? "apprenant" : "personnel";

  const [{ data }, { data: autres }] = await Promise.all([
    supabase.rpc("statuts_pointage", { p_debut: jour, p_fin: jour, p_categorie: cat }),
    supabase.rpc("statuts_pointage", { p_debut: jour, p_fin: jour, p_categorie: cat === "personnel" ? "apprenant" : "personnel" }),
  ]);
  const toutes = (data ?? []) as LigneStatut[];
  const compte = (liste: LigneStatut[]) => ({
    total: liste.length,
    present: liste.filter((l) => l.statut === "present").length,
    retard: liste.filter((l) => l.statut === "retard").length,
    absent: liste.filter((l) => l.statut === "absent").length,
    permission: liste.filter((l) => l.statut === "permission").length,
    attendu: liste.filter((l) => l.statut === "attendu").length,
    partis: liste.filter((l) => l.depart).length,
  });
  const c = compte(toutes);
  const c2 = compte((autres ?? []) as LigneStatut[]);

  const groupes = [...new Set(toutes.map(groupeDe))].sort();
  const q = (p.q ?? "").toLowerCase();
  const lignes = toutes.filter((l) =>
    (!p.statut || (p.statut === "parti" ? !!l.depart : l.statut === p.statut)) &&
    (!p.groupe || groupeDe(l) === p.groupe) &&
    (!q || `${l.nom} ${l.prenom} ${l.matricule ?? ""}`.toLowerCase().includes(q)));
  const parGroupe = new Map<string, LigneStatut[]>();
  for (const l of lignes) parGroupe.set(groupeDe(l), [...(parGroupe.get(groupeDe(l)) ?? []), l]);

  const filtre = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams({ jour, cat, ...(p.groupe ? { groupe: p.groupe } : {}), ...(p.q ? { q: p.q } : {}) });
    for (const [k, v] of Object.entries(extra)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    return `/gestion/pointage?${u}`;
  };
  const taux = c.total ? Math.round(((c.present + c.retard) / Math.max(1, c.total - c.attendu - (toutes.filter((l) => l.statut === "repos").length))) * 100) : 0;

  return (
    <>
      <div className="g-page-head">
        <h1>Pointage &amp; contrôle des présences</h1>
        <p>Arrivées, départs, retards, absences et permissions du personnel et des apprenants, mis à jour à chaque scan du QR code.</p>
      </div>
      <Onglets actif="jour" gestion={gestion} />

      <div className="g-seg">
        <Link href={`/gestion/pointage?jour=${jour}&cat=personnel`} className={cat === "personnel" ? "is-active" : ""}>
          Personnel <small>{cat === "personnel" ? c.present + c.retard : c2.present + c2.retard}/{cat === "personnel" ? c.total : c2.total}</small>
        </Link>
        <Link href={`/gestion/pointage?jour=${jour}&cat=apprenant`} className={cat === "apprenant" ? "is-active" : ""}>
          Apprenants <small>{cat === "apprenant" ? c.present + c.retard : c2.present + c2.retard}/{cat === "apprenant" ? c.total : c2.total}</small>
        </Link>
        {jour === aujourdhui && <RafraichirEnDirect tables={["pointages", "demandes"]} />}
      </div>

      <div className="g-stats pt-kpis">
        <Link href={filtre({ statut: undefined })} className="g-stat"><strong>{taux}%</strong><span>Taux de présence</span></Link>
        <Link href={filtre({ statut: "present" })} className="g-stat is-ok"><strong>{c.present}</strong><span>À l&#39;heure</span></Link>
        <Link href={filtre({ statut: "retard" })} className="g-stat is-late"><strong>{c.retard}</strong><span>En retard</span></Link>
        <Link href={filtre({ statut: "absent" })} className="g-stat is-ko"><strong>{c.absent}</strong><span>Absents</span></Link>
        <Link href={filtre({ statut: "permission" })} className="g-stat is-progress"><strong>{c.permission}</strong><span>Permissions</span></Link>
        <Link href={filtre({ statut: "attendu" })} className="g-stat"><strong>{c.attendu}</strong><span>Encore attendus</span></Link>
        <Link href={filtre({ statut: "parti" })} className="g-stat"><strong>{c.partis}</strong><span>Déjà partis</span></Link>
      </div>

      <form className="g-search">
        <input type="hidden" name="cat" value={cat} />
        <input type="date" name="jour" defaultValue={jour} max={aujourdhui} />
        <select name="groupe" defaultValue={p.groupe ?? ""}>
          <option value="">{cat === "personnel" ? "Tous les services" : "Tous les départements et filières"}</option>
          {groupes.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <select name="statut" defaultValue={p.statut ?? ""}>
          <option value="">Toutes les situations</option>
          {Object.entries(STATUTS_POINTAGE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          <option value="parti">Déjà partis</option>
        </select>
        <input type="search" name="q" defaultValue={p.q ?? ""} placeholder="Nom, matricule…" />
        <button type="submit" className="btn-hero-primary btn-sm">Filtrer</button>
      </form>

      {lignes.length === 0 && <div className="g-card"><p className="g-empty">Aucune personne ne correspond à ces critères.</p></div>}
      {[...parGroupe.entries()].map(([groupe, liste]) => {
        const g = compte(liste);
        return (
          <section key={groupe} className="g-card">
            <div className="g-card-head">
              <h2>{groupe}</h2>
              <span className="g-detail">{g.present + g.retard}/{g.total} présents · {g.retard} retard(s) · {g.absent} absent(s) · {g.permission} permission(s)</span>
            </div>
            <div className="g-table-wrap">
              <table className="g-table">
                <thead><tr><th>Nom</th><th>Prévu</th><th>Arrivée</th><th>Départ</th><th>Situation</th><th>Détail</th>{gestion && <th>Corriger</th>}</tr></thead>
                <tbody>
                  {liste.map((l) => (
                    <tr key={l.personne_id}>
                      <td>
                        <Link href={`/gestion/pointage/personne/${l.personne_id}`} className="g-lien-fiche"><strong>{l.nom} {l.prenom}</strong></Link><br />
                        <small>{l.categorie === "personnel" ? roleLabel(l.role) : l.matricule ?? "Sans matricule"}</small>
                      </td>
                      <td>{l.heure_prevue?.slice(0, 5)}</td>
                      <td>{hm(l.arrivee) || "—"}{l.methode && <><br /><small>{l.methode === "qr" ? "QR téléphone" : l.methode === "badge" ? "Badge" : "Manuel"}</small></>}</td>
                      <td>{hm(l.depart) || "—"}{l.depart_anticipe && <><br /><small className="g-danger">avant l&#39;heure</small></>}</td>
                      <td>
                        <span className={`g-status ${STATUTS_POINTAGE[l.statut]?.className}`}>{STATUTS_POINTAGE[l.statut]?.label}</span>
                        {l.retard_min > 0 && <><br /><small>+{l.retard_min} min</small></>}
                      </td>
                      <td className="g-detail">{l.motif ?? ""}</td>
                      {gestion && (
                        <td>
                          <details className="g-details">
                            <summary>Modifier</summary>
                            <ActionForm action={saisirPointage} submitLabel="Enregistrer" className="g-form" submitClassName="btn-hero-primary btn-sm">
                              <input type="hidden" name="jour" value={jour} />
                              <input type="hidden" name="categorie" value={l.categorie} />
                              <input type="hidden" name="profil_id" value={l.profil_id ?? ""} />
                              <input type="hidden" name="apprenant_id" value={l.apprenant_id ?? ""} />
                              <input type="hidden" name="heure_prevue" value={l.heure_prevue ?? ""} />
                              <label className="field"><span>Situation</span>
                                <select name="situation" defaultValue="auto">
                                  <option value="auto">Selon les heures saisies</option>
                                  <option value="absent">Absent</option>
                                  <option value="permission">Permission / congé</option>
                                  <option value="effacer">Effacer le pointage</option>
                                </select>
                              </label>
                              <label className="field"><span>Arrivée</span><input type="time" name="arrivee" defaultValue={hm(l.arrivee)} /></label>
                              <label className="field"><span>Départ</span><input type="time" name="depart" defaultValue={hm(l.depart)} /></label>
                              <label className="field"><span>Note</span><input name="note" placeholder="Motif de la correction" /></label>
                            </ActionForm>
                          </details>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
