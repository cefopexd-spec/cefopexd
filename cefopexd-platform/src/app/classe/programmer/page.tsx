import { redirect } from "next/navigation";
import ActionForm from "@/components/forms/ActionForm";
import { ChampDateHeure } from "@/components/HeureLocale";
import { requireProfil, roleActif } from "@/lib/session";
import { ACCES_SESSION, ROLES_PERSONNEL, TYPES_SESSION, roleLabel } from "@/lib/roles";
import BarreClasse from "../BarreClasse";
import { programmerSession } from "../actions";

export const metadata = { title: "Programmer une session" };

type Props = { searchParams: Promise<{ id?: string; type?: string }> };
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
        <ActionForm action={programmerSession} submitLabel={s ? "Enregistrer les modifications" : "Programmer et prévenir les participants"} className="g-card g-form" submitClassName="btn-hero-red">
          {s && <input type="hidden" name="id" value={s.id} />}
          <h2 className="form-section-title">La session</h2>
          <div className="form-grid">
            <label className="field field-full"><span>Titre <em>*</em></span><input name="titre" required minLength={2} maxLength={160} defaultValue={s?.titre ?? ""} placeholder="Ex. : Réseaux informatiques — chapitre 3" /></label>
            <label className="field"><span>Type</span>
              <select name="type" defaultValue={type}>
                {Object.entries(TYPES_SESSION).filter(([k]) => k !== "direct").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <ChampDateHeure name="debut" defaut={s?.debut} label="Date et heure de début *" />
            <label className="field"><span>Durée prévue</span>
              <select name="duree_min" defaultValue={String(s?.duree_min ?? 90)}>
                {[30, 45, 60, 90, 120, 150, 180, 240, 300, 480].map((d) => <option key={d} value={d}>{d >= 60 ? `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ""}` : `${d} min`}</option>)}
              </select>
            </label>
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
            <label className="field field-full"><span>Accès</span>
              <select name="acces" defaultValue={s?.acces ?? (type === "reunion" ? "personnel" : type === "evenement" ? "public" : "filiere")}>
                {Object.entries(ACCES_SESSION).filter(([k]) => k !== "groupe").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field"><span>Filière (cours)</span>
              <select name="filiere_id" defaultValue={s?.filiere_id ?? ""}>
                <option value="">—</option>
                {(filieres ?? []).map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            </label>
            <label className="field"><span>Matière</span>
              <select name="matiere_id" defaultValue={s?.matiere_id ?? ""}>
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

          <h2 className="form-section-title">Déroulement</h2>
          <div className="cv-options">
            <label className="g-check"><input type="checkbox" name="micro_coupe_entree" defaultChecked={s ? s.micro_coupe_entree : true} /> Micros coupés à l&#39;entrée</label>
            <label className="g-check"><input type="checkbox" name="camera_coupee_entree" defaultChecked={!!s?.camera_coupee_entree} /> Caméras coupées à l&#39;entrée</label>
            <label className="g-check"><input type="checkbox" name="salle_attente" defaultChecked={!!s?.salle_attente} /> Salle d&#39;attente : j&#39;admets chaque participant</label>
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
