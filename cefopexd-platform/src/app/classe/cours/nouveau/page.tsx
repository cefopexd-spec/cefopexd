import { redirect } from "next/navigation";
import ActionForm from "@/components/forms/ActionForm";
import { requireProfil, roleActif } from "@/lib/session";
import { roleLabel } from "@/lib/roles";
import { COULEURS_COURS, SELECT_COURS, type Cours } from "@/lib/campus";
import BarreClasse from "../../BarreClasse";
import { enregistrerCours } from "../actions";

export const metadata = { title: "Créer un cours" };

type Props = { searchParams: Promise<{ id?: string; filiere?: string }> };
type Membre = { id: string; prenom: string | null; nom: string | null; pseudo: string; role: string };

/* =============================================
   CRÉER OU MODIFIER UN COURS DU CAMPUS
   ============================================= */
export default async function NouveauCoursPage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, profil } = await requireProfil("/classe/cours/nouveau");
  const role = roleActif(profil);
  if (!role || !["professeur", "dg", "admin", "pedagogique"].includes(role)) redirect("/classe");
  const gestion = ["dg", "admin", "pedagogique"].includes(role);

  const [{ data: filieres }, { data: matieres }, { data: annuaire }, existant] = await Promise.all([
    supabase.from("filieres").select("id, nom").eq("active", true).order("nom"),
    supabase.from("matieres").select("id, nom, filiere_id").order("nom"),
    gestion ? supabase.rpc("annuaire") : Promise.resolve({ data: [] }),
    p.id ? supabase.from("cours").select(SELECT_COURS).eq("id", p.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const c = existant.data as unknown as Cours | null;
  if (p.id && !c) redirect("/classe");
  const profs = ((annuaire ?? []) as Membre[]).filter((m) => ["professeur", "dg", "admin", "pedagogique", "fondateur"].includes(m.role));
  const nom = (m: Membre) => [m.prenom, m.nom].filter(Boolean).join(" ") || m.pseudo;

  return (
    <>
      <BarreClasse retour={c ? `/classe/cours/${c.id}` : "/classe"} titre={c ? "Modifier le cours" : "Créer un cours"} />
      <main className="cv-main cv-narrow">
        <ActionForm action={enregistrerCours} submitLabel={c ? "Enregistrer le cours" : "Créer le cours"} className="g-card g-form" submitClassName="btn-hero-primary">
          {c && <input type="hidden" name="id" value={c.id} />}
          <h2 className="form-section-title">Le cours</h2>
          <div className="form-grid">
            <label className="field field-full"><span>Intitulé du cours <em>*</em></span>
              <input name="titre" required minLength={2} maxLength={160} defaultValue={c?.titre ?? ""} placeholder="Ex. : Comptabilité générale — semestre 1" />
            </label>
            <label className="field"><span>Filière</span>
              <select name="filiere_id" defaultValue={c?.filiere_id ?? p.filiere ?? ""}>
                <option value="">Toutes les filières (cours commun)</option>
                {(filieres ?? []).map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            </label>
            <label className="field"><span>Matière</span>
              <select name="matiere_id" defaultValue={c?.matiere_id ?? ""}>
                <option value="">—</option>
                {(filieres ?? []).map((f) => {
                  const liste = (matieres ?? []).filter((m) => m.filiere_id === f.id);
                  return liste.length ? <optgroup key={f.id} label={f.nom}>{liste.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</optgroup> : null;
                })}
              </select>
            </label>
            <label className="field"><span>Niveau / promotion</span>
              <input name="niveau" maxLength={80} defaultValue={c?.niveau ?? ""} placeholder="Ex. : 1re année, Licence 2…" />
            </label>
            {gestion && (
              <label className="field"><span>Professeur responsable</span>
                <select name="professeur_id" defaultValue={c?.professeur_id ?? profil.id}>
                  {profs.map((m) => <option key={m.id} value={m.id}>{nom(m)} — {roleLabel(m.role)}</option>)}
                </select>
              </label>
            )}
            <label className="field field-full"><span>Présentation</span>
              <textarea name="description" rows={4} maxLength={4000} defaultValue={c?.description ?? ""} placeholder="Ce que couvre le cours, son organisation, les prérequis…" />
            </label>
            <label className="field field-full"><span>Objectifs pédagogiques</span>
              <textarea name="objectifs" rows={3} maxLength={4000} defaultValue={c?.objectifs ?? ""} placeholder="Un objectif par ligne : à la fin du cours, l'étudiant saura…" />
            </label>
            <div className="field field-full">
              <span>Couleur du cours</span>
              <div className="cp-couleurs" role="radiogroup" aria-label="Couleur du cours">
                {COULEURS_COURS.map((k) => (
                  <label key={k} className="cp-couleur" style={{ background: k }}>
                    <input type="radio" name="couleur" value={k} defaultChecked={(c?.couleur ?? COULEURS_COURS[0]) === k} aria-label={k} />
                  </label>
                ))}
              </div>
            </div>
            <label className="g-check field-full"><input type="checkbox" name="publie" defaultChecked={c?.publie ?? false} /> Publier le cours (les étudiants de la filière y ont accès)</label>
          </div>
          <p className="field-hint">Vous pourrez ensuite déposer les vidéos, documents et leçons, donner des devoirs et des quiz, et programmer les cours en direct, depuis n&#39;importe quel pays.</p>
        </ActionForm>
      </main>
    </>
  );
}
