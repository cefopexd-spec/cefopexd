import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, CloudOff } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import PrintButton from "@/components/PrintButton";
import { requireGestion } from "@/lib/session";
import { STATUTS_POINTAGE, TYPES_DEMANDE, roleLabel } from "@/lib/roles";
import Onglets from "../Onglets";
import { genererRapportJour } from "../actions";
import EnteteImpression from "@/components/EnteteImpression";

export const metadata: Metadata = { title: "Journal du pointage" };

type Stats = { effectif?: number; presents?: number; retards?: number; minutes_retard?: number; absents?: number; permissions?: number; attendus?: number; departs?: number; departs_anticipes?: number };
type Rapport = {
  jour: string; ouvre?: boolean; personnel: Stats; apprenants: Stats;
  demandes: { deposees: number; acceptees: number; refusees: number; en_attente: number };
  retards: { nom: string; categorie: string; detail: string | null; minutes: number; arrivee: string }[];
  absents: { nom: string; categorie: string; detail: string | null }[];
  decisions: { type: string; statut: string; circuit: string | null; demandeur: string; valideur: string; heure: string; du: string; au: string | null; motif: string }[];
};
type Ligne = { personne_id: string; categorie: string; nom: string | null; prenom: string | null; matricule: string | null; role: string; service: string | null; filiere: string | null; arrivee: string | null; depart: string | null; retard_min: number; depart_anticipe: boolean; methode: string | null; statut: string; motif: string | null; pointage_id: string | null };
type Props = { searchParams: Promise<{ periode?: string; jour?: string }> };

const PERIODES = [["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"], ["annee", "Année"]] as const;
const CIRCUITS: Record<string, string> = { pedagogique: "Directeur des études", rh: "Ressources humaines", dg: "Directeur Général" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const ajout = (j: string, n: number) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const heure = (d: string | null) => (d ? new Date(d).toISOString().slice(11, 16) : "—");
const jourFr = (j: string, o: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" }) =>
  new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { ...o, timeZone: "UTC" });
const n = (v: number | undefined) => v ?? 0;

/* Bornes de la période (semaine du lundi au dimanche, Lomé = UTC) */
function bornes(periode: string, jour: string): [string, string, string, string] {
  const d = new Date(`${jour}T12:00:00Z`);
  if (periode === "semaine") {
    const lundi = ajout(jour, -((d.getUTCDay() + 6) % 7));
    return [lundi, ajout(lundi, 6), ajout(lundi, -7), ajout(lundi, 7)];
  }
  if (periode === "mois") {
    const debut = `${jour.slice(0, 7)}-01`;
    const fin = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
    return [debut, fin, iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))), iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)))];
  }
  if (periode === "annee") {
    const a = d.getUTCFullYear();
    return [`${a}-01-01`, `${a}-12-31`, `${a - 1}-01-01`, `${a + 1}-01-01`];
  }
  return [jour, jour, ajout(jour, -1), ajout(jour, 1)];
}

function Tuiles({ titre, s }: { titre: string; s: Stats }) {
  return (
    <div className="jr-bloc">
      <h3>{titre} <small>{n(s.effectif)} personne(s)</small></h3>
      <div className="g-stats">
        <div className="g-stat is-ok"><strong>{n(s.presents)}</strong><span>Présents</span></div>
        <div className="g-stat is-late"><strong>{n(s.retards)}</strong><span>Retards ({n(s.minutes_retard)} min)</span></div>
        <div className="g-stat is-ko"><strong>{n(s.absents)}</strong><span>Absents</span></div>
        <div className="g-stat"><strong>{n(s.permissions)}</strong><span>En permission</span></div>
        <div className="g-stat"><strong>{n(s.departs)}</strong><span>Départs pointés{n(s.departs_anticipes) ? ` (${n(s.departs_anticipes)} anticipés)` : ""}</span></div>
      </div>
    </div>
  );
}

/* =============================================
   JOURNAL DU POINTAGE — ce que le DG reçoit chaque soir à 21 h
   Toutes les activités de la journée, puis les bilans par semaine, mois et année.
   ============================================= */
export default async function JournalPointagePage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, role } = await requireGestion("pointage");
  const { data: autorise } = await supabase.rpc("peut_voir_rapport_pointage");
  if (!autorise) redirect("/gestion/pointage");
  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const periode = PERIODES.some(([k]) => k === p.periode) ? p.periode! : "jour";
  const jour = p.jour && /^\d{4}-\d{2}-\d{2}$/.test(p.jour) && p.jour <= aujourdhui ? p.jour : aujourdhui;
  const [debut, fin, precedent, suivant] = bornes(periode, jour);
  const lien = (j: string, per = periode) => `/gestion/pointage/journal?periode=${per}&jour=${j}`;

  // Rapports enregistrés de la période ; aujourd'hui est calculé en direct
  const { data: stockes } = await supabase.from("rapports_pointage_jour").select("jour, donnees, genere_le").gte("jour", debut).lte("jour", fin).order("jour");
  const rapports = new Map<string, Rapport>((stockes ?? []).map((r) => [r.jour as string, r.donnees as Rapport]));
  const genere = new Map<string, string>((stockes ?? []).map((r) => [r.jour as string, r.genere_le as string]));
  if ((aujourdhui >= debut && aujourdhui <= fin) || (periode === "jour" && !rapports.has(jour))) {
    const cible = periode === "jour" ? jour : aujourdhui;
    const { data } = await supabase.rpc("calculer_rapport_pointage", { p_jour: cible });
    if (data) rapports.set(cible, data as Rapport);
  }

  const somme = (cat: "personnel" | "apprenants", k: keyof Stats, liste: Rapport[]) => liste.reduce((s, r) => s + n(r[cat]?.[k]), 0);
  const liste = [...rapports.values()].filter((r) => r.jour >= debut && r.jour <= fin).sort((a, b) => a.jour.localeCompare(b.jour));
  const total = (cat: "personnel" | "apprenants"): Stats => ({
    effectif: Math.max(0, ...liste.map((r) => n(r[cat]?.effectif))),
    presents: somme(cat, "presents", liste), retards: somme(cat, "retards", liste), minutes_retard: somme(cat, "minutes_retard", liste),
    absents: somme(cat, "absents", liste), permissions: somme(cat, "permissions", liste), departs: somme(cat, "departs", liste),
    departs_anticipes: somme(cat, "departs_anticipes", liste),
  });

  // Vue du jour : toutes les activités (arrivées, départs, absences, permissions)
  let lignes: Ligne[] = [];
  const horsLigne = new Set<string>();
  if (periode === "jour") {
    const [{ data: s }, { data: pts }] = await Promise.all([
      supabase.rpc("statuts_pointage", { p_debut: jour, p_fin: jour, p_categorie: "tous" }),
      supabase.from("pointages").select("id, hors_ligne").eq("jour", jour).eq("hors_ligne", true),
    ]);
    lignes = ((s ?? []) as Ligne[]).filter((l) => l.statut !== "repos");
    for (const x of pts ?? []) horsLigne.add(x.id as string);
  }
  const r = rapports.get(jour);

  // Vue de l'année : regroupement par mois
  const parMois = periode === "annee"
    ? Array.from({ length: 12 }, (_, i) => {
        const m = `${jour.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
        const duMois = liste.filter((x) => x.jour.startsWith(m));
        return { m, jours: duMois.length, liste: duMois };
      }).filter((x) => x.jours > 0)
    : [];

  const titre = periode === "jour" ? jourFr(jour)
    : periode === "semaine" ? `Semaine du ${jourFr(debut, { day: "numeric", month: "long" })} au ${jourFr(fin, { day: "numeric", month: "long", year: "numeric" })}`
      : periode === "mois" ? jourFr(debut, { month: "long", year: "numeric" }) : `Année ${jour.slice(0, 4)}`;

  return (
    <>
      <EnteteImpression titre="Journal du pointage" detail={titre} />
      <div className="g-page-head">
        <h1>Journal du pointage</h1>
        <p>Chaque soir à 21 h, le rapport de la journée est enregistré automatiquement et le Directeur Général reçoit une notification. Consultez ici toutes les activités, jour par jour, et les bilans de la semaine, du mois et de l&#39;année.</p>
      </div>
      <div className="no-print"><Onglets actif="journal" gestion={role === "dg" || role === "admin"} /></div>

      <div className="jr-barre no-print">
        <nav className="g-tabs" aria-label="Période">
          {PERIODES.map(([k, l]) => <Link key={k} href={lien(jour, k)} className={periode === k ? "is-active" : ""}>{l}</Link>)}
        </nav>
        <div className="jr-nav">
          <Link href={lien(precedent)} className="btn-hero-ghost btn-sm" aria-label="Période précédente"><ChevronLeft size={16} /></Link>
          <form className="g-inline">
            <input type="hidden" name="periode" value={periode} />
            <input type="date" name="jour" defaultValue={jour} max={aujourdhui} />
            <button type="submit" className="btn-hero-primary btn-sm">Afficher</button>
          </form>
          {suivant <= aujourdhui && <Link href={lien(suivant)} className="btn-hero-ghost btn-sm" aria-label="Période suivante"><ChevronRight size={16} /></Link>}
          <PrintButton />
        </div>
      </div>

      <h2 className="jr-titre">{titre}</h2>

      {periode === "jour" ? (
        r ? (
          <>
            <p className="field-hint">
              {jour === aujourdhui ? "Situation en direct (le rapport définitif est enregistré à 21 h)." : genere.get(jour) ? `Rapport enregistré le ${new Date(genere.get(jour)!).toLocaleString("fr-FR", { timeZone: "Africa/Lome" })}.` : "Rapport calculé à la demande."}
              {r.ouvre === false && " Jour non ouvré."}
            </p>
            <Tuiles titre="Personnel et professeurs" s={r.personnel} />
            <Tuiles titre="Apprenants" s={r.apprenants} />
            <div className="g-stats">
              <div className="g-stat"><strong>{r.demandes.deposees}</strong><span>Demandes déposées</span></div>
              <div className="g-stat is-ok"><strong>{r.demandes.acceptees}</strong><span>Acceptées</span></div>
              <div className="g-stat is-ko"><strong>{r.demandes.refusees}</strong><span>Refusées</span></div>
              <div className="g-stat is-late"><strong>{r.demandes.en_attente}</strong><span>En attente (toutes)</span></div>
            </div>

            <section className="g-card">
              <div className="g-card-head"><h2>Toutes les activités de la journée</h2></div>
              <div className="g-table-wrap">
                <table className="g-table g-table-compact">
                  <thead><tr><th>Nom</th><th>Statut</th><th>Service / filière</th><th>Arrivée</th><th>Départ</th><th>Situation</th></tr></thead>
                  <tbody>
                    {lignes.length === 0 && <tr><td colSpan={6} className="g-empty">Aucune activité.</td></tr>}
                    {lignes.map((l) => (
                      <tr key={l.personne_id}>
                        <td><Link href={`/gestion/pointage/personne/${l.personne_id}`}>{[l.prenom, l.nom].filter(Boolean).join(" ") || "—"}</Link>{l.matricule && <small> · {l.matricule}</small>}</td>
                        <td>{l.categorie === "apprenant" ? "Apprenant" : roleLabel(l.role)}</td>
                        <td>{l.filiere ?? l.service ?? "—"}</td>
                        <td>{heure(l.arrivee)}{l.retard_min > 0 && <small className="jr-retard"> +{l.retard_min} min</small>}</td>
                        <td>{heure(l.depart)}{l.depart_anticipe && <small className="jr-retard"> anticipé</small>}</td>
                        <td>
                          <span className={`g-status ${STATUTS_POINTAGE[l.statut]?.className ?? ""}`}>{STATUTS_POINTAGE[l.statut]?.label ?? l.statut}</span>
                          {l.pointage_id && horsLigne.has(l.pointage_id) && <span className="jr-hl" title="Pointé sans Internet, envoyé plus tard"><CloudOff size={13} /> hors ligne</span>}
                          {l.statut === "permission" && l.motif && <small> {l.motif}</small>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="g-card">
              <div className="g-card-head"><h2>Permissions validées ou refusées ce jour</h2></div>
              {r.decisions.length === 0 ? <p className="g-empty">Aucune décision ce jour.</p> : (
                <div className="g-table-wrap">
                  <table className="g-table g-table-compact">
                    <thead><tr><th>Heure</th><th>Demandeur</th><th>Type</th><th>Période</th><th>Décision</th><th>Par</th></tr></thead>
                    <tbody>
                      {r.decisions.map((d, i) => (
                        <tr key={i}>
                          <td>{d.heure}</td>
                          <td>{d.demandeur || "—"}<small> {d.motif}</small></td>
                          <td>{TYPES_DEMANDE[d.type] ?? d.type}</td>
                          <td>{new Date(d.du).toLocaleDateString("fr-FR")}{d.au && d.au !== d.du ? ` → ${new Date(d.au).toLocaleDateString("fr-FR")}` : ""}</td>
                          <td><span className={`g-status ${d.statut === "approuvee" ? "is-ok" : "is-ko"}`}>{d.statut === "approuvee" ? "Acceptée" : "Refusée"}</span></td>
                          <td>{d.valideur || "—"}<small> ({CIRCUITS[d.circuit ?? "dg"]})</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {jour !== aujourdhui && (
              <ActionForm action={genererRapportJour} submitLabel="Recalculer et enregistrer le rapport de ce jour" className="g-form no-print" submitClassName="btn-hero-ghost btn-sm">
                <input type="hidden" name="jour" value={jour} />
              </ActionForm>
            )}
          </>
        ) : <p className="g-empty">Aucun rapport pour ce jour.</p>
      ) : (
        <>
          <Tuiles titre="Personnel et professeurs — total de la période" s={total("personnel")} />
          <Tuiles titre="Apprenants — total de la période" s={total("apprenants")} />
          <section className="g-card">
            <div className="g-card-head"><h2>{periode === "annee" ? "Mois par mois" : "Jour par jour"}</h2></div>
            <div className="g-table-wrap">
              <table className="g-table g-table-compact">
                <thead>
                  <tr>
                    <th>{periode === "annee" ? "Mois" : "Jour"}</th>
                    <th>Personnel présents</th><th>Retards</th><th>Absents</th><th>Permissions</th>
                    <th>Apprenants présents</th><th>Retards</th><th>Absents</th><th>Permissions</th>
                    <th>Demandes acceptées</th>
                  </tr>
                </thead>
                <tbody>
                  {(periode === "annee" ? parMois.map((x) => ({ cle: x.m, label: jourFr(`${x.m}-01`, { month: "long" }), lien: lien(`${x.m}-01`, "mois"), l: x.liste }))
                    : liste.map((x) => ({ cle: x.jour, label: jourFr(x.jour, { weekday: "short", day: "numeric", month: "short" }), lien: lien(x.jour, "jour"), l: [x] }))
                  ).map(({ cle, label, lien: href, l }) => (
                    <tr key={cle}>
                      <td><Link href={href}>{label}</Link></td>
                      <td>{somme("personnel", "presents", l)}</td><td>{somme("personnel", "retards", l)}</td><td>{somme("personnel", "absents", l)}</td><td>{somme("personnel", "permissions", l)}</td>
                      <td>{somme("apprenants", "presents", l)}</td><td>{somme("apprenants", "retards", l)}</td><td>{somme("apprenants", "absents", l)}</td><td>{somme("apprenants", "permissions", l)}</td>
                      <td>{l.reduce((s, x) => s + n(x.demandes?.acceptees), 0)}</td>
                    </tr>
                  ))}
                  {liste.length === 0 && <tr><td colSpan={10} className="g-empty">Aucun rapport sur cette période.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
