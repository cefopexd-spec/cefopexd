import Link from "next/link";
import { CalendarClock, Monitor, QrCode, Settings } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import FileUpload from "@/components/forms/FileUpload";
import CodeQR from "@/components/qr/CodeQR";
import { nomComplet, requireProfil, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL, STATUTS_POINTAGE, TYPES_DEMANDE, dateHeure } from "@/lib/roles";
import { deposerDemande } from "../(public)/mon-espace/actions";
import Pointer from "./Pointer";
import { carteDuMembre, estApprenantPointage } from "./carte";

export const metadata = { title: "Mon pointage" };

type Ligne = { jour: string; arrivee: string | null; depart: string | null; retard_min: number; statut: string; motif: string | null; heure_prevue: string };
const heure = (d: string | null) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "—");
const jourFr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

/* =============================================
   MON POINTAGE — pointer, voir sa situation, demander une permission
   ============================================= */
type Props = { searchParams: Promise<{ scan?: string }> };

export default async function MonPointagePage({ searchParams }: Props) {
  const { scan } = await searchParams;
  const { supabase, user, profil } = await requireProfil("/pointage");
  const role = roleActif(profil);
  const estPersonnel = !!role && ROLES_PERSONNEL.includes(role);
  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const debutMois = `${aujourdhui.slice(0, 8)}01`;

  const [{ data: apprenant }, { data: reglages }, { data: badge }, { data: demandes }] = await Promise.all([
    supabase.from("apprenants").select("id, filieres(nom)").eq("profil_id", user.id).in("statut", ["actif", "suspendu"]).limit(1).maybeSingle(),
    supabase.from("pointage_reglages").select("*").eq("id", 1).maybeSingle(),
    supabase.rpc("mon_badge"),
    supabase.from("demandes").select("id, type, date_debut, date_fin, statut, motif, reponse, created_at").eq("demandeur_id", user.id).order("created_at", { ascending: false }).limit(10),
  ]);
  // Un pré-inscrit ou un compte « apprenant » sans dossier pointe aussi (dossier provisoire créé au scan)
  const categorie = estPersonnel ? "personnel" : apprenant || (await estApprenantPointage(supabase, user.id, role)) ? "apprenant" : null;
  const personne = estPersonnel ? user.id : apprenant?.id;
  const { data: historique } = categorie && personne
    ? await supabase.rpc("statuts_pointage", { p_debut: debutMois, p_fin: aujourdhui, p_categorie: categorie, p_personne: personne })
    : { data: [] };
  const lignes = (historique ?? []) as Ligne[];
  const auj = lignes.find((l) => l.jour === aujourdhui);
  const bilan = {
    presences: lignes.filter((l) => ["present", "retard"].includes(l.statut)).length,
    retards: lignes.filter((l) => l.statut === "retard").length,
    minutes: lignes.reduce((s, l) => s + (l.statut === "retard" ? l.retard_min : 0), 0),
    absences: lignes.filter((l) => l.statut === "absent").length,
  };
  const borne = !!role && ["dg", "admin", "secretaire", "surveillant"].includes(role);
  const carte = categorie ? await carteDuMembre(supabase, profil, role) : null;
  // Qui valide la demande ? (hiérarchie du centre)
  const valideur = !estPersonnel
    ? "le Directeur des études (responsable pédagogique)"
    : role && ["pedagogique", "admin", "dg", "fondateur", "principal"].includes(role)
      ? "le Directeur Général"
      : "le responsable des ressources humaines";

  return (
    <div className="pt-page">
      <section className="pt-hero">
        <div>
          <span className="pt-kicker">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lome" })}</span>
          <h1>Bonjour {nomComplet(profil)}</h1>
          {auj ? (
            <p>
              Aujourd&#39;hui : <span className={`g-status ${STATUTS_POINTAGE[auj.statut]?.className}`}>{STATUTS_POINTAGE[auj.statut]?.label}</span>
              {auj.arrivee && <> · arrivée {heure(auj.arrivee)}</>}{auj.depart && <> · départ {heure(auj.depart)}</>}
              {" "}· heure prévue {auj.heure_prevue?.slice(0, 5)}
            </p>
          ) : (
            <p>{categorie ? "Pointez à votre arrivée et à votre départ." : "Votre compte n'est relié à aucun dossier : faites votre pré-inscription ou demandez au secrétariat de valider votre compte."}</p>
          )}
        </div>
        {categorie && <Pointer geo={!!reglages?.geo_actif} carte={carte} autoScan={scan === "1"} />}
      </section>

      {(borne || estPersonnel) && (
        <div className="pt-links">
          {borne && <Link href="/pointage/borne" className="btn-hero-red btn-sm"><Monitor size={16} /> Ouvrir la borne de pointage</Link>}
          {estPersonnel && role !== "professeur" && <Link href="/gestion/pointage" className="btn-hero-ghost btn-sm"><Settings size={16} /> Contrôle des présences</Link>}
        </div>
      )}

      {categorie && (
        <div className="pt-grid">
          <section className="g-card">
            <div className="g-card-head"><h2>Ce mois-ci</h2></div>
            <div className="g-kv">
              <div><span>Jours de présence</span><strong>{bilan.presences}</strong></div>
              <div><span>Retards</span><strong>{bilan.retards} ({bilan.minutes} min)</strong></div>
              <div><span>Absences</span><strong>{bilan.absences}</strong></div>
            </div>
            <div className="g-table-wrap">
              <table className="g-table g-table-compact">
                <thead><tr><th>Jour</th><th>Arrivée</th><th>Départ</th><th>Situation</th></tr></thead>
                <tbody>
                  {lignes.filter((l) => l.statut !== "repos").map((l) => (
                    <tr key={l.jour}>
                      <td>{jourFr(l.jour)}</td>
                      <td>{heure(l.arrivee)}</td>
                      <td>{heure(l.depart)}</td>
                      <td>
                        <span className={`g-status ${STATUTS_POINTAGE[l.statut]?.className}`}>{STATUTS_POINTAGE[l.statut]?.label}</span>
                        {l.retard_min > 0 && <small> +{l.retard_min} min</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="g-card">
            <div className="g-card-head"><h2><QrCode size={18} /> Mon badge</h2></div>
            <p className="g-empty">Sans téléphone ? Présentez ce badge (imprimé ou à l&#39;écran) devant la caméra de la borne.</p>
            {badge && <div className="pt-badge"><CodeQR valeur={badge as string} taille={200} label="Mon badge de pointage" /><strong>{nomComplet(profil)}</strong><small>{estPersonnel ? "Personnel" : apprenant?.filieres ? (apprenant.filieres as unknown as { nom: string }).nom : "Apprenant"}</small></div>}
          </section>
        </div>
      )}

      <section className="g-card">
        <div className="g-card-head"><h2><CalendarClock size={18} /> Fiche de permission, absence, congé</h2></div>
        <p className="pt-circuit">Votre demande, avec son justificatif, est validée par <strong>{valideur}</strong>. Une fois acceptée, la journée est comptée « en permission » dans le pointage, et le Directeur Général la retrouve dans son rapport du soir.</p>
        <ActionForm action={deposerDemande} submitLabel="Envoyer la demande" className="g-form" submitClassName="btn-hero-primary btn-sm">
          {apprenant && <input type="hidden" name="apprenant_id" value={apprenant.id} />}
          <div className="form-grid">
            <label className="field"><span>Type</span>
              <select name="type" required defaultValue="permission">
                {Object.entries(TYPES_DEMANDE).filter(([k]) => estPersonnel || !["conge", "mission"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field"><span>Heure (retard ou sortie)</span><input type="time" name="heure" /></label>
            <label className="field"><span>Du</span><input type="date" name="date_debut" required defaultValue={aujourdhui} /></label>
            <label className="field"><span>Au (facultatif)</span><input type="date" name="date_fin" /></label>
            <label className="field field-full"><span>Motif</span><textarea name="motif" required rows={3} placeholder="Expliquez la raison de votre demande" /></label>
          </div>
          <FileUpload label="Justificatif (certificat, convocation, ordre de mission…)" categorie="justificatif" dossier="justificatifs" hint="PDF, Word ou photo du document — 10 Mo au plus. Facultatif pour un simple retard." />
        </ActionForm>
        {(demandes ?? []).length > 0 && (
          <ul className="g-notifs" style={{ marginTop: 14 }}>
            {(demandes ?? []).map((d) => (
              <li key={d.id}>
                <div>
                  <strong>{TYPES_DEMANDE[d.type] ?? d.type} — {new Date(d.date_debut).toLocaleDateString("fr-FR")}{d.date_fin && d.date_fin !== d.date_debut ? ` au ${new Date(d.date_fin).toLocaleDateString("fr-FR")}` : ""}</strong>
                  <span>{d.motif}</span>
                  {d.reponse && <span>Réponse : {d.reponse}</span>}
                  <small>Envoyée le {dateHeure(d.created_at)}</small>
                </div>
                <span className={`g-status ${d.statut === "approuvee" ? "is-ok" : d.statut === "refusee" ? "is-ko" : "is-pending"}`}>
                  {d.statut === "approuvee" ? "Acceptée" : d.statut === "refusee" ? "Refusée" : "En attente"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
