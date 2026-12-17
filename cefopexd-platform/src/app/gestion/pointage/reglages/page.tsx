import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ActionForm from "@/components/forms/ActionForm";
import { requireGestion } from "@/lib/session";
import { ROLES_PERSONNEL, SERVICES_PERSONNEL, roleLabel, serviceParDefaut } from "@/lib/roles";
import Onglets from "../Onglets";
import { designerRH, majHorairesFilieres, majReglagesPointage, majServices, renouvelerSecret } from "../actions";

export const metadata: Metadata = { title: "Réglages du pointage" };

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/* =============================================
   RÉGLAGES DU POINTAGE (direction et administration)
   ============================================= */
export default async function ReglagesPointagePage() {
  const { supabase, role } = await requireGestion("pointage");
  if (role !== "dg" && role !== "admin") redirect("/gestion/pointage");
  const [{ data: r }, { data: filieres }, { data: personnel }] = await Promise.all([
    supabase.from("pointage_reglages").select("*").eq("id", 1).single(),
    supabase.from("filieres").select("id, nom, departement, heure_debut, heure_fin").order("nom"),
    supabase.from("profils").select("id, nom, prenom, role, service").eq("statut", "valide").in("role", [...ROLES_PERSONNEL, "fondateur"]).order("nom"),
  ]);
  const hm = (v: string | null | undefined) => (v ? v.slice(0, 5) : "");

  return (
    <>
      <div className="g-page-head">
        <h1>Réglages du pointage</h1>
        <p>Horaires, tolérance de retard, jours ouvrés, contrôle de la présence physique au centre, services du personnel et horaires des filières.</p>
      </div>
      <Onglets actif="reglages" gestion />

      <section className="g-card">
        <div className="g-card-head"><h2>Horaires et règles</h2></div>
        <ActionForm action={majReglagesPointage} submitLabel="Enregistrer les réglages" className="g-form" submitClassName="btn-hero-primary btn-sm">
          <div className="form-grid g-inline-form">
            <label className="field"><span>Personnel : début</span><input type="time" name="heure_debut_personnel" defaultValue={hm(r?.heure_debut_personnel)} required /></label>
            <label className="field"><span>Personnel : fin</span><input type="time" name="heure_fin_personnel" defaultValue={hm(r?.heure_fin_personnel)} required /></label>
            <label className="field"><span>Tolérance de retard (min)</span><input type="number" name="tolerance_min" min={0} max={120} defaultValue={r?.tolerance_min ?? 10} /></label>
            <label className="field"><span>Apprenants : début (par défaut)</span><input type="time" name="heure_debut_apprenants" defaultValue={hm(r?.heure_debut_apprenants)} required /></label>
            <label className="field"><span>Apprenants : fin (par défaut)</span><input type="time" name="heure_fin_apprenants" defaultValue={hm(r?.heure_fin_apprenants)} required /></label>
            <label className="field"><span>Changement du QR (secondes)</span><input type="number" name="rotation_s" min={10} max={300} defaultValue={r?.rotation_s ?? 30} /></label>
          </div>
          <fieldset className="g-fieldset">
            <legend>Jours ouvrés</legend>
            {JOURS.map((j, i) => (
              <label key={j} className="g-check"><input type="checkbox" name="jours" value={i + 1} defaultChecked={(r?.jours ?? []).includes(i + 1)} /> {j}</label>
            ))}
          </fieldset>
          <fieldset className="g-fieldset">
            <legend>Présence physique au centre</legend>
            <label className="g-check"><input type="checkbox" name="geo_actif" defaultChecked={!!r?.geo_actif} /> Refuser le pointage d&#39;un téléphone situé hors du centre</label>
            <div className="form-grid g-inline-form">
              <label className="field"><span>Latitude du centre</span><input name="latitude" inputMode="decimal" defaultValue={r?.latitude ?? ""} placeholder="ex. 6.4250" /></label>
              <label className="field"><span>Longitude du centre</span><input name="longitude" inputMode="decimal" defaultValue={r?.longitude ?? ""} placeholder="ex. 1.3050" /></label>
              <label className="field"><span>Rayon autorisé (mètres)</span><input type="number" name="rayon_m" min={30} max={5000} defaultValue={r?.rayon_m ?? 300} /></label>
            </div>
            <p className="field-hint">Astuce : sur Google Maps, faites un appui long sur le bâtiment du centre pour lire ses coordonnées.</p>
          </fieldset>
        </ActionForm>
      </section>

      <section className="g-card">
        <div className="g-card-head"><h2>Départements et horaires des filières</h2></div>
        <ActionForm action={majHorairesFilieres} submitLabel="Enregistrer les filières" className="g-form" submitClassName="btn-hero-primary btn-sm">
          <div className="g-table-wrap">
            <table className="g-table g-table-compact">
              <thead><tr><th>Filière</th><th>Département</th><th>Début des cours</th><th>Fin des cours</th></tr></thead>
              <tbody>
                {(filieres ?? []).map((f) => (
                  <tr key={f.id}>
                    <td><input type="hidden" name="filiere_id" value={f.id} /><strong>{f.nom}</strong></td>
                    <td><input className="g-input" name={`departement_${f.id}`} defaultValue={f.departement ?? ""} /></td>
                    <td><input className="g-input" type="time" name={`debut_${f.id}`} defaultValue={hm(f.heure_debut)} /></td>
                    <td><input className="g-input" type="time" name={`fin_${f.id}`} defaultValue={hm(f.heure_fin)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="field-hint">Laissez les heures vides pour appliquer les horaires par défaut des apprenants.</p>
        </ActionForm>
      </section>

      <section className="g-card">
        <div className="g-card-head"><h2>Services du personnel</h2></div>
        <ActionForm action={majServices} submitLabel="Enregistrer les services" className="g-form" submitClassName="btn-hero-primary btn-sm">
          <datalist id="services">{SERVICES_PERSONNEL.map((s) => <option key={s} value={s} />)}</datalist>
          <div className="g-table-wrap">
            <table className="g-table g-table-compact">
              <thead><tr><th>Membre du personnel</th><th>Fonction</th><th>Service / département</th></tr></thead>
              <tbody>
                {(personnel ?? []).map((m) => (
                  <tr key={m.id}>
                    <td><input type="hidden" name="profil_id" value={m.id} /><strong>{m.nom} {m.prenom}</strong></td>
                    <td>{roleLabel(m.role)}</td>
                    <td><input className="g-input" list="services" name={`service_${m.id}`} defaultValue={m.service ?? ""} placeholder={serviceParDefaut(m.role)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ActionForm>
      </section>

      {role === "dg" && (
        <section className="g-card">
          <div className="g-card-head"><h2>Validation des permissions (hiérarchie)</h2></div>
          <p className="g-empty">Apprenants → Directeur des études · Personnel et professeurs → responsable des ressources humaines · Responsables (études, administration, RH) → Directeur Général. Vous pouvez toujours décider vous-même.</p>
          <ActionForm action={designerRH} submitLabel="Enregistrer le responsable RH" className="g-form" submitClassName="btn-hero-primary btn-sm">
            <label className="field"><span>Responsable des ressources humaines</span>
              <select name="responsable_rh" defaultValue={r?.responsable_rh ?? ""}>
                <option value="">— Administration (RAF) par défaut —</option>
                {(personnel ?? []).filter((p) => !["dg", "fondateur"].includes(p.role)).map((p) => (
                  <option key={p.id} value={p.id}>{[p.prenom, p.nom].filter(Boolean).join(" ") || "Sans nom"} — {roleLabel(p.role)}</option>
                ))}
              </select>
            </label>
          </ActionForm>
        </section>
      )}

      {role === "dg" && (
        <section className="g-card">
          <div className="g-card-head"><h2>Sécurité des badges</h2></div>
          <p className="g-empty">En cas de perte ou de vol de badges, générez un nouveau secret : tous les anciens badges deviennent inutilisables (le QR de la borne continue de fonctionner).</p>
          <ActionForm action={renouvelerSecret} submitLabel="Générer un nouveau secret" className="g-form" submitClassName="btn-hero-red btn-sm"><span /></ActionForm>
        </section>
      )}
    </>
  );
}
