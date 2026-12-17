import type { Metadata } from "next";
import Link from "next/link";
import { Download, Globe, MonitorSmartphone, Star, Users } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { roleLabel } from "@/lib/roles";
import { LOGICIELS, PLATEFORMES, type Plateforme } from "@/lib/logiciels";

export const metadata: Metadata = { title: "Statistiques du site et des logiciels" };

type Props = { searchParams: Promise<{ jours?: string }> };
type Jour = { jour: string; public: number; apprenants: number; personnel: number; autres: number; pages: number };
type Stats = {
  debut: string;
  aujourdhui: { visites: number; visiteurs: number; apprenants: number; personnel: number; public: number };
  periode: { visites: number; visiteurs: number; connectes: number };
  par_jour: Jour[];
  pages: { chemin: string; vues: number; visiteurs: number }[];
  sources: Record<string, number>;
  appareils: Record<string, number>;
  utilisateurs: { profil_id: string; nom: string; role: string; pages: number; jours: number; derniere: string }[];
  logiciels: { logiciel: string; plateforme: string; telechargements: number; installations: number; utilisateurs: number }[];
  avis: { total: number; moyenne: number | null; nouveaux: number };
};
type Pointage = { categorie: string; statut: string };

/* Séries du graphique : couleurs catégorielles dans un ordre fixe (identité de chaque public) */
const SERIES = [
  { cle: "public", nom: "Visiteurs", couleur: "#257de0" },
  { cle: "apprenants", nom: "Apprenants", couleur: "#f47230" },
  { cle: "personnel", nom: "Personnel", couleur: "#00b894" },
  { cle: "autres", nom: "Parents et membres", couleur: "#f2a600" },
] as const;
const SOURCES: Record<string, string> = { web: "Navigateur", application: "Application installée", android: "CeFoPExD Visio Android", bureau: "CeFoPExD Visio ordinateur" };
const APPAREILS: Record<string, string> = { mobile: "Téléphone", tablette: "Tablette", ordinateur: "Ordinateur", inconnu: "Inconnu" };
const nf = (n: number | null | undefined) => (n ?? 0).toLocaleString("fr-FR");

/* =============================================
   STATISTIQUES (direction) : fréquentation du site chaque jour (visiteurs, apprenants, personnel),
   pages consultées, application et logiciels (téléchargements, installations, utilisation),
   avis, et situation du pointage du jour séparée personnel / apprenants
   ============================================= */
export default async function StatistiquesPage({ searchParams }: Props) {
  const p = await searchParams;
  const jours = [7, 30, 90, 365].includes(Number(p.jours)) ? Number(p.jours) : 30;
  const { supabase } = await requireGestion("statistiques");
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [{ data, error }, { data: pointage }] = await Promise.all([
    supabase.rpc("statistiques_site", { p_jours: jours }),
    supabase.rpc("statuts_pointage", { p_debut: aujourdhui, p_fin: aujourdhui, p_categorie: "tous" }),
  ]);
  const s = data as Stats | null;

  const bilan = (cat: string) => {
    const l = ((pointage ?? []) as Pointage[]).filter((x) => x.categorie === cat);
    const n = (st: string) => l.filter((x) => x.statut === st).length;
    const attendus = l.filter((x) => x.statut !== "repos").length;
    return { total: l.length, present: n("present"), retard: n("retard"), absent: n("absent"), permission: n("permission"), taux: attendus ? Math.round(((n("present") + n("retard")) / attendus) * 100) : 0 };
  };
  const personnel = bilan("personnel");
  const apprenants = bilan("apprenant");

  const parJour = s?.par_jour ?? [];
  const max = Math.max(1, ...parJour.map((j) => j.public + j.apprenants + j.personnel + j.autres));

  return (
    <>
      <div className="g-page-head">
        <h1>Statistiques du site et des logiciels</h1>
        <p>Qui consulte le site chaque jour, quelles pages, depuis quels appareils ; téléchargements et installations des logiciels CeFoPExD ; avis reçus.</p>
      </div>

      <nav className="g-tabs" aria-label="Période">
        {[7, 30, 90, 365].map((j) => <Link key={j} href={`?jours=${j}`} className={j === jours ? "is-active" : ""}>{j === 365 ? "12 mois" : `${j} jours`}</Link>)}
      </nav>

      {error && <div className="form-error" role="alert">{error.message.includes("statistiques_site") ? "Les statistiques s'activeront après la mise à jour de la base de données." : error.message}</div>}

      <h2 className="form-section-title">Pointage d&#39;aujourd&#39;hui</h2>
      <div className="st-duo">
        {[{ t: "Personnel", b: personnel, cat: "personnel" }, { t: "Apprenants", b: apprenants, cat: "apprenant" }].map(({ t, b, cat }) => (
          <Link key={cat} href={`/gestion/pointage?cat=${cat}`} className="g-card st-pointage">
            <strong>{t}</strong>
            <span className="st-grand">{b.taux}%</span>
            <small>{b.present} à l&#39;heure · {b.retard} en retard · {b.absent} absent(s) · {b.permission} permission(s) — sur {b.total}</small>
          </Link>
        ))}
      </div>

      <h2 className="form-section-title">Fréquentation</h2>
      <div className="g-stats">
        <div className="g-stat"><strong>{nf(s?.aujourdhui.visiteurs)}</strong><span>Visiteurs aujourd&#39;hui</span></div>
        <div className="g-stat"><strong>{nf(s?.aujourdhui.public)}</strong><span>Public (sans compte)</span></div>
        <div className="g-stat"><strong>{nf(s?.aujourdhui.apprenants)}</strong><span>Apprenants connectés</span></div>
        <div className="g-stat"><strong>{nf(s?.aujourdhui.personnel)}</strong><span>Personnel connecté</span></div>
        <div className="g-stat"><strong>{nf(s?.periode.visiteurs)}</strong><span>Visiteurs sur la période</span></div>
        <div className="g-stat"><strong>{nf(s?.periode.visites)}</strong><span>Pages vues</span></div>
      </div>

      <section className="g-card">
        <div className="g-card-head"><h2><Users size={18} /> Visiteurs par jour</h2></div>
        <ul className="st-legende" aria-label="Légende">
          {SERIES.map((x) => <li key={x.cle}><i style={{ background: x.couleur }} /> {x.nom}</li>)}
        </ul>
        {parJour.length === 0 ? <p className="g-empty">Aucune visite enregistrée sur la période.</p> : (
          <div className="st-graphe" role="img" aria-label={`Visiteurs par jour sur ${jours} jours`}>
            {parJour.map((j) => {
              const total = j.public + j.apprenants + j.personnel + j.autres;
              const date = new Date(`${j.jour}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
              return (
                <div key={j.jour} className="st-col" tabIndex={0}>
                  <div className="st-pile" style={{ height: `${(total / max) * 100}%` }}>
                    {SERIES.map((x) => j[x.cle] > 0 && <span key={x.cle} style={{ flexGrow: j[x.cle], background: x.couleur }} />)}
                  </div>
                  <div className="st-info" role="tooltip">
                    <strong>{date} · {total} visiteur(s)</strong>
                    {SERIES.map((x) => <span key={x.cle}><i style={{ background: x.couleur }} /> {x.nom} : {j[x.cle]}</span>)}
                    <span>{j.pages} page(s) vue(s)</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <details className="g-details">
          <summary>Voir le tableau des chiffres</summary>
          <div className="g-table-wrap">
            <table className="g-table">
              <thead><tr><th>Jour</th>{SERIES.map((x) => <th key={x.cle}>{x.nom}</th>)}<th>Pages vues</th></tr></thead>
              <tbody>{[...parJour].reverse().map((j) => <tr key={j.jour}><td>{new Date(`${j.jour}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</td>{SERIES.map((x) => <td key={x.cle}>{j[x.cle]}</td>)}<td>{j.pages}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      <div className="g-grid-2">
        <section className="g-card">
          <div className="g-card-head"><h2><Globe size={18} /> Pages les plus consultées</h2></div>
          <div className="g-table-wrap">
            <table className="g-table">
              <thead><tr><th>Page</th><th>Vues</th><th>Visiteurs</th></tr></thead>
              <tbody>{(s?.pages ?? []).map((x) => <tr key={x.chemin}><td><code>{x.chemin}</code></td><td>{nf(x.vues)}</td><td>{nf(x.visiteurs)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <section className="g-card">
          <div className="g-card-head"><h2><MonitorSmartphone size={18} /> Accès et appareils</h2></div>
          <ul className="st-liste">
            {Object.entries(s?.sources ?? {}).map(([k, v]) => <li key={k}><span>{SOURCES[k] ?? k}</span><strong>{nf(v)}</strong></li>)}
          </ul>
          <ul className="st-liste">
            {Object.entries(s?.appareils ?? {}).map(([k, v]) => <li key={k}><span>{APPAREILS[k] ?? k}</span><strong>{nf(v)}</strong></li>)}
          </ul>
        </section>
      </div>

      <section className="g-card">
        <div className="g-card-head"><h2><Download size={18} /> Logiciels CeFoPExD</h2><Link href="/logiciels" className="g-link-btn">Page de téléchargement</Link></div>
        {(s?.logiciels ?? []).length === 0 ? <p className="g-empty">Aucun téléchargement ni installation enregistré pour le moment.</p> : (
          <div className="g-table-wrap">
            <table className="g-table">
              <thead><tr><th>Logiciel</th><th>Système</th><th>Téléchargements</th><th>Installations</th><th>Utilisateurs (période)</th></tr></thead>
              <tbody>{(s?.logiciels ?? []).map((x) => (
                <tr key={`${x.logiciel}-${x.plateforme}`}>
                  <td>{LOGICIELS.find((l) => l.id === x.logiciel)?.nom ?? x.logiciel}</td>
                  <td>{PLATEFORMES[x.plateforme as Plateforme] ?? x.plateforme}</td>
                  <td>{nf(x.telechargements)}</td><td>{nf(x.installations)}</td><td>{nf(x.utilisateurs)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <div className="g-grid-2">
        <section className="g-card">
          <div className="g-card-head"><h2><Users size={18} /> Le personnel qui utilise le site</h2></div>
          {(s?.utilisateurs ?? []).length === 0 ? <p className="g-empty">Aucune connexion du personnel sur la période.</p> : (
            <ul className="st-liste">
              {(s?.utilisateurs ?? []).map((u) => (
                <li key={u.profil_id}><span>{u.nom || "—"} <small>{roleLabel(u.role)}</small></span><strong>{u.jours} j · {nf(u.pages)} pages</strong></li>
              ))}
            </ul>
          )}
        </section>
        <section className="g-card">
          <div className="g-card-head"><h2><Star size={18} /> Avis</h2><Link href="/gestion/avis" className="g-link-btn">Gérer les avis</Link></div>
          <div className="g-stats">
            <div className="g-stat"><strong>{s?.avis.moyenne ?? "—"}</strong><span>Note moyenne / 5</span></div>
            <div className="g-stat"><strong>{nf(s?.avis.total)}</strong><span>Avis reçus</span></div>
            <div className="g-stat"><strong>{nf(s?.avis.nouveaux)}</strong><span>Nouveaux sur la période</span></div>
          </div>
        </section>
      </div>
    </>
  );
}
