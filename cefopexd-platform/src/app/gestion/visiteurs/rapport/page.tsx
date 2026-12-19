import type { Metadata } from "next";
import Link from "next/link";
import PrintButton from "@/components/PrintButton";
import TelechargerDocument from "@/components/TelechargerDocument";
import { requireGestion } from "@/lib/session";
import { dureeVisite, heureLome, pieceLabel } from "@/lib/visiteurs";
import OngletsVisiteurs from "../Onglets";

export const metadata: Metadata = { title: "Rapport journalier des visiteurs" };

type Props = { searchParams: Promise<{ jour?: string }> };
type Ligne = {
  id: string; numero: number; arrivee: string; depart: string | null; motif: string | null; personne_visitee: string | null; mode_arrivee: string;
  visiteur: { id: string; nom: string; prenom: string; telephone: string | null; piece_type: string; piece_numero: string | null; nb_visites: number; created_at: string; recto_cle: string | null };
};

const PAR_FEUILLE = 7;
const aujourdhui = () => new Date().toISOString().slice(0, 10);

/* =============================================
   RAPPORT JOURNALIER DES VISITEURS (à consulter le soir, à imprimer ou archiver)
   Une ligne par visite : selfie, pièce, heures d'arrivée et de sortie, durée, motif.
   ============================================= */
export default async function RapportVisiteurs({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase } = await requireGestion("visiteurs");
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(p.jour ?? "") ? p.jour! : aujourdhui();
  const { data } = await supabase.from("visites_portail")
    .select("id, numero, arrivee, depart, motif, personne_visitee, mode_arrivee, visiteur:visiteurs(id, nom, prenom, telephone, piece_type, piece_numero, nb_visites, created_at, recto_cle)")
    .eq("jour", jour).order("arrivee", { ascending: true }).limit(1000);
  const lignes = (data ?? []) as unknown as Ligne[];
  const sansSortie = lignes.filter((l) => !l.depart).length;
  const nouveaux = lignes.filter((l) => l.visiteur.created_at.slice(0, 10) === jour).length;
  const personnes = new Set(lignes.map((l) => l.visiteur.id)).size;
  const motifs = new Map<string, number>();
  for (const l of lignes) motifs.set(l.motif ?? "Non précisé", (motifs.get(l.motif ?? "Non précisé") ?? 0) + 1);
  const feuilles: Ligne[][] = [];
  for (let i = 0; i < Math.max(1, lignes.length); i += PAR_FEUILLE) feuilles.push(lignes.slice(i, i + PAR_FEUILLE));
  const dateLongue = new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "full", timeZone: "UTC" });
  const img = (id: string, t: string) => `/api/visiteurs/image?v=${id}&t=${t}`;

  return (
    <>
      <div className="g-page-head no-print">
        <h1>Rapport journalier des visiteurs</h1>
        <p>Toutes les visites du jour, classées par heure d&#39;arrivée, avec les photos et les pièces. À consulter le soir, à imprimer ou à archiver en PDF.</p>
      </div>
      <div className="no-print"><OngletsVisiteurs actif="rapport" /></div>
      <div className="vg-barre no-print">
        <form className="vg-jour">
          <label>Jour <input type="date" name="jour" defaultValue={jour} max={aujourdhui()} /></label>
          <button type="submit" className="btn-hero-ghost btn-sm">Afficher</button>
          <Link href={`/gestion/visiteurs?jour=${jour}`} className="g-link-btn">Ouvrir les visites de ce jour</Link>
        </form>
      </div>
      <div className="g-actions no-print">
        <PrintButton label="Imprimer le rapport" />
        <TelechargerDocument cible=".vg-rapport-feuille" nom={`Rapport-visiteurs-${jour}`} titre="Télécharger le rapport" />
      </div>

      <div className="vg-rapport">
        {feuilles.map((f, n) => (
          <section key={n} className="vg-rapport-feuille">
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-cefopexd.png" alt="CeFoPExD" />
              <div>
                <strong>RAPPORT JOURNALIER DES VISITEURS</strong>
                <span>{dateLongue}</span>
              </div>
              <em>Page {n + 1}/{feuilles.length}</em>
            </header>
            {n === 0 && (
              <div className="vg-rapport-chiffres">
                <div><b>{lignes.length}</b><span>visites</span></div>
                <div><b>{personnes}</b><span>personnes</span></div>
                <div><b>{nouveaux}</b><span>nouveaux visiteurs</span></div>
                <div><b>{lignes.length - sansSortie}</b><span>sorties enregistrées</span></div>
                <div className={sansSortie ? "is-alerte" : ""}><b>{sansSortie}</b><span>sans sortie</span></div>
              </div>
            )}
            {n === 0 && motifs.size > 0 && (
              <p className="vg-rapport-motifs">{[...motifs.entries()].sort((a, b) => b[1] - a[1]).map(([m, c]) => `${m} : ${c}`).join(" · ")}</p>
            )}
            {lignes.length === 0 ? <p className="g-empty">Aucune visite enregistrée ce jour-là.</p> : (
              <table className="vg-rapport-table">
                <thead><tr><th>N°</th><th>Visage</th><th>Pièce</th><th>Visiteur</th><th>Arrivée</th><th>Sortie</th><th>Motif</th></tr></thead>
                <tbody>
                  {f.map((l) => (
                    <tr key={l.id}>
                      <td>V-{String(l.numero).padStart(5, "0")}</td>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <td><img src={img(l.visiteur.id, "photo")} alt="" className="vg-rapport-visage" /></td>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <td>{l.visiteur.recto_cle ? <img src={img(l.visiteur.id, "recto")} alt="" className="vg-rapport-piece" /> : "—"}</td>
                      <td>
                        <b>{l.visiteur.prenom} {l.visiteur.nom}</b>
                        <small>{l.visiteur.telephone}</small>
                        <small>{pieceLabel(l.visiteur.piece_type)} n° {l.visiteur.piece_numero}</small>
                      </td>
                      <td><b>{heureLome(l.arrivee)}</b>{l.mode_arrivee === "agent" && <small>par un agent</small>}</td>
                      <td>{l.depart ? <><b>{heureLome(l.depart)}</b><small>{dureeVisite(l.arrivee, l.depart)}</small></> : <span className="vg-dedans">Non enregistrée</span>}</td>
                      <td>{l.motif ?? "—"}{l.personne_visitee && <small>{l.personne_visitee}</small>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <footer>CeFoPExD · Contrôle d&#39;accès des visiteurs · Rapport généré automatiquement · Document confidentiel</footer>
          </section>
        ))}
      </div>
    </>
  );
}
