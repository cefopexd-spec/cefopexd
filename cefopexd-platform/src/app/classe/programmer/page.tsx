import { redirect } from "next/navigation";
import ActionForm from "@/components/forms/ActionForm";
import { ChampDateHeure } from "@/components/HeureLocale";
import { requireProfil, roleActif } from "@/lib/session";
import { ACCES_SESSION, PUBLICS_LIVE, ROLES_PERSONNEL, TYPES_SESSION, roleLabel } from "@/lib/roles";
import BarreClasse from "../BarreClasse";
import { DUREES, JOURS, texteDuree } from "@/lib/recurrence";
import { programmerSession } from "../actions";
import { ChampLieu, JoursRapides } from "@/components/live/ChampsProgrammation";

export const metadata = { title: "Programmer une session" };

type Props = { searchParams: Promise<{ id?: string; type?: string; cours?: string }> };
type Membre = { id: string; prenom: string | null; nom: string | null; pseudo: string; role: string; filiere: string | null };

/* =============================================
   PROGRAMMER UN COURS EN LIGNE, UNE RÉUNION OU UN GRAND ÉVÉNEMENT
   ============================================= */
export default async function ProgrammerPage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, profil } = await requireProfil("/classe/programmer");
  const role = roleActif(profil);
  if (!role || !ROLES_PERSONNEL.includes(role)) redirect("/classe");

  const [{ data: filieres }, { data: matieres }, { data: annuaire }, session, participants] = await Promise.all([
    supabase.from("filieres").select("id, nom").eq("active", true).order("nom"),
    supabase.from("matieres").select("id, nom, filiere_id").order("nom"),
    supabase.rpc("annuaire"),
    p.id ? supabase.from("sessions_live").select("*").eq("id", p.id).maybeSingle() : Promise.resolve({ data: null }),
    p.id ? supabase.from("session_participants").select("profil_id, role").eq("session_id", p.id) : Promise.resolve({ data: [] }),
  ]);
  // Direct d'un cours du Campus : titre, filière et matière déjà remplis
  const coursId = p.cours ?? (session.data?.cours_id as string | null | undefined) ?? null;
  const { data: coursLie } = coursId
    ? await supabase.from("cours").select("id, titre, filiere_id, matiere_id").eq("id", coursId).maybeSingle()
    : { data: null };
  const s = session.data;
  if (p.id && !s) redirect("/classe");
  const membres = (annuaire ?? []) as Membre[];
  const personnel = membres.filter((m) => [...ROLES_PERSONNEL, "fondateur"].includes(m.role as never));
  const coanim = new Set((participants.data ?? []).filter((x) => x.role === "coanimateur").map((x) => x.profil_id));
  const invites = new Set((participants.data ?? []).filter((x) => x.role === "invite").map((x) => x.profil_id));
  const nom = (m: Membre) => [m.prenom, m.nom].filter(Boolean).join(" ") || m.pseudo;
  const type = s?.type ?? (p.type && TYPES_SESSION[p.type] ? p.type : "cours");
  const peutDesigner = ["dg", "admin", "pedagogique"].includes(role);

  return (
    <>
      <BarreClasse retour={s ? `/classe/${s.id}` : "/classe"} titre={s ? "Modifier la session" : "Programmer une session"} />
      <main className="cv-main cv-narrow">
        <ActionForm action={programmerSession} submitLabel={s ? "Enregistrer les modifications" : "Créer le lien et prévenir les participants"} className="g-card g-form" submitClassName="btn-hero-red">
          {s && <input type="hidden" name="id" value={s.id} />}
          {coursLie && <input type="hidden" name="cours_id" value={coursLie.id} />}
          {coursLie && <p className="cp-lie">Cours en direct du Campus : <strong>{coursLie.titre}</strong>. Les étudiants le retrouveront dans l&#39;espace du cours.</p>}
          <h2 className="form-section-title">La session</h2>
          <div className="form-grid">
            <label className="field field-full"><span>Titre <em>*</em></span><input name="titre" required minLength={2} maxLength={160} defaultValue={s?.titre ?? (coursLie ? `${coursLie.titre} — cours en direct` : "")} placeholder="Ex. : Réunion pédagogique de rentrée" /></label>
            <label className="field field-full"><span>Thème</span><input name="theme" maxLength={200} defaultValue={s?.theme ?? ""} placeholder="Ex. : Bilan du trimestre et projets de stage" /></label>
            <ChampLieu defaut={s?.lieu} />
            <label className="field"><span>Type</span>
              <select name="type" defaultValue={type}>
                {Object.entries(TYPES_SESSION).filter(([k]) => k !== "direct").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <ChampDateHeure name="debut" defaut={s?.debut} label="Date et heure de début *" />
            <label className="field"><span>Durée (jusqu&#39;à 24 h)</span>
              <select name="duree_min" defaultValue={String(s?.duree_min ?? 90)}>
                {[...new Set([...DUREES, s?.duree_min ?? 90])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{texteDuree(d)}</option>)}
              </select>
            </label>
            <div className="field field-full lv-repetition">
              <label className="g-check"><input type="checkbox" name="repeter" defaultChecked={(s?.jours_semaine ?? []).length > 0} /> Répéter ce même lien certains jours de la semaine</label>
              <JoursRapides />
              <div className="lv-repetition-detail">
                <div className="lv-jours" role="group" aria-label="Jours de répétition">
                  {JOURS.map((j) => (
                    <label key={j.n} className="lv-jour"><input type="checkbox" name="jours" value={j.n} defaultChecked={(s?.jours_semaine ?? []).includes(j.n)} /><span>{j.court}</span></label>
                  ))}
                </div>
                <label className="field"><span>Jusqu&#39;au</span><input type="date" name="repetition_fin" defaultValue={s?.repetition_fin ?? ""} /></label>
                <p className="field-hint">Le même lien et le même code servent à chaque séance, à la même heure et pour la même durée.</p>
              </div>
            </div>
            {peutDesigner && (
              <label className="field"><span>Animateur principal</span>
                <select name="animateur_id" defaultValue={s?.animateur_id ?? profil.id}>
                  {personnel.map((m) => <option key={m.id} value={m.id}>{nom(m)} — {roleLabel(m.role)}</option>)}
                </select>
              </label>
            )}
            <label className="field field-full"><span>Description / programme</span><textarea name="description" rows={3} defaultValue={s?.description ?? ""} placeholder="Objectifs, prérequis, documents à préparer…" /></label>
          </div>

          <h2 className="form-section-title">Qui peut rejoindre ?</h2>
          <div className="form-grid">
            <label className="field field-full"><span>Type de lien</span>
              <select name="acces" defaultValue={s?.acces ?? (coursLie && !coursLie.filiere_id ? "apprenants" : type === "reunion" ? "personnel" : type === "evenement" ? "public" : "filiere")}>
                <optgroup label="Lien public">
                  <option value="public">{ACCES_SESSION.public}</option>
                </optgroup>
                <optgroup label="Lien privé (compte CeFoPExD exigé)">
                  {Object.entries(ACCES_SESSION).filter(([k]) => !["groupe", "public"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </optgroup>
              </select>
            </label>
            <fieldset className="field field-full lv-publics">
              <legend>Envoyer le lien à (cochez un ou plusieurs publics)</legend>
              <div className="lv-publics-grille">
                {PUBLICS_LIVE.map((x) => (
                  <label key={x.value} className="lv-public">
                    <input type="checkbox" name="publics" value={x.value} defaultChecked={(s?.publics ?? []).includes(x.value)} />
                    <span><strong>{x.label}</strong><small>{x.detail}</small></span>
                  </label>
                ))}
              </div>
              <label className="g-check"><input type="checkbox" name="email_publics" defaultChecked={!s} /> Envoyer aussi le lien par e-mail aux publics cochés</label>
              <p className="field-hint">Les publics cochés reçoivent une notification dans leur espace CeFoPExD avec le lien et le code. Avec « Uniquement les publics cochés », seuls eux (et les invités) peuvent entrer : le lien reste privé. Avec un lien public, n&#39;importe qui peut entrer et les publics cochés sont simplement prévenus.</p>
            </fieldset>
            <label className="g-check field-full"><input type="checkbox" name="diffuser_tv" defaultChecked={!!s?.diffuser_tv} /> Lien public : diffuser aussi en direct sur CeFoPExD TV (cefopexd.com/tv), où chacun regarde sans compte</label>
            <label className="g-check field-full"><input type="checkbox" name="invites_coordonnees" defaultChecked={s ? s.invites_coordonnees !== false : true} /> Lien public : demander l&#39;e-mail ou le numéro de téléphone de chaque invité (en plus du prénom et du nom)</label>
            <div className="field field-full lv-repetition">
              <label className="g-check"><input type="checkbox" name="protege" defaultChecked={!!s?.protege} /> Protéger la réunion par un mot de passe</label>
              <div className="lv-repetition-detail">
                <label className="field"><span>Mot de passe</span><input name="mot_de_passe" minLength={4} maxLength={40} autoComplete="off" placeholder={s?.protege ? "Laisser vide pour le conserver" : "4 caractères minimum"} /></label>
              </div>
            </div>
            <label className="field"><span>Filière (cours)</span>
              <select name="filiere_id" defaultValue={s?.filiere_id ?? coursLie?.filiere_id ?? ""}>
                <option value="">—</option>
                {(filieres ?? []).map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            </label>
            <label className="field"><span>Matière</span>
              <select name="matiere_id" defaultValue={s?.matiere_id ?? coursLie?.matiere_id ?? ""}>
                <option value="">—</option>
                {(filieres ?? []).map((f) => (
                  <optgroup key={f.id} label={f.nom}>
                    {(matieres ?? []).filter((m) => m.filiere_id === f.id).map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="g-check field-full"><input type="checkbox" name="cle_requise" defaultChecked={!!s?.cle_requise} /> Formation en ligne payante : les apprenants doivent activer une clé d&#39;accès</label>
          </div>
          <details className="g-details" open={invites.size > 0 || coanim.size > 0}>
            <summary>Co-animateurs et invités ({coanim.size + invites.size})</summary>
            <div className="form-grid">
              <label className="field"><span>Co-animateurs (mêmes droits que vous)</span>
                <select name="coanimateurs" multiple size={8} defaultValue={[...coanim]}>
                  {personnel.map((m) => <option key={m.id} value={m.id}>{nom(m)} — {roleLabel(m.role)}</option>)}
                </select>
              </label>
              <label className="field"><span>Invités (quel que soit l&#39;accès choisi)</span>
                <select name="invites" multiple size={8} defaultValue={[...invites]}>
                  {membres.map((m) => <option key={m.id} value={m.id}>{nom(m)} — {m.filiere ?? roleLabel(m.role)}</option>)}
                </select>
              </label>
            </div>
            <p className="field-hint">Maintenez Ctrl (ou ⌘) pour en choisir plusieurs. Chacun reçoit une notification et un e-mail.</p>
          </details>
          <label className="field field-full"><span>Inviter des personnes extérieures par e-mail</span>
            <textarea name="emails_externes" rows={2} placeholder="adresse1@exemple.com, adresse2@exemple.com…" />
          </label>
          <p className="field-hint">Elles reçoivent le lien, le code, la date et l&#39;heure. Pour un lien privé, elles devront avoir un compte CeFoPExD.</p>

          <h2 className="form-section-title">Déroulement</h2>
          <div className="cv-options">
            <label className="g-check"><input type="checkbox" name="micro_coupe_entree" defaultChecked={s ? s.micro_coupe_entree : true} /> Micros coupés à l&#39;entrée</label>
            <label className="g-check"><input type="checkbox" name="camera_coupee_entree" defaultChecked={!!s?.camera_coupee_entree} /> Caméras coupées à l&#39;entrée</label>
            <label className="g-check"><input type="checkbox" name="salle_attente" defaultChecked={s ? !!s.salle_attente : true} /> Salle d&#39;attente : j&#39;accepte chaque participant avant son entrée</label>
            <label className="g-check"><input type="checkbox" name="mode_conference" defaultChecked={s ? !s.participants_parlent : type === "evenement"} /> Mode conférence : seuls les animateurs parlent, la parole se demande en levant la main</label>
            <label className="g-check"><input type="checkbox" name="chat_actif" defaultChecked={s ? s.chat_actif : true} /> Discussion écrite (chat) ouverte aux participants</label>
            <label className="g-check"><input type="checkbox" name="ecran_tous" defaultChecked={s?.partage_ecran === "tous"} /> Tout le monde peut partager son écran</label>
            <label className="g-check"><input type="checkbox" name="enregistrement_auto" defaultChecked={!!s?.enregistrement_auto} /> Proposer l&#39;enregistrement dès l&#39;ouverture (replay)</label>
          </div>
        </ActionForm>
      </main>
    </>
  );
}
