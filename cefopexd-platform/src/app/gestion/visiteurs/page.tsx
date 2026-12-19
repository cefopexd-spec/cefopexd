import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Clock, DoorOpen, LogIn, LogOut, Search, UserPlus, Users } from "lucide-react";
import RafraichirEnDirect from "@/components/RafraichirEnDirect";
import { requireGestion } from "@/lib/session";
import { dureeVisite, heureLome, pieceLabel } from "@/lib/visiteurs";
import OngletsVisiteurs from "./Onglets";
import { enregistrerSortie } from "./actions";

export const metadata: Metadata = { title: "Visiteurs & portail" };

type Props = { searchParams: Promise<{ jour?: string; vue?: string; q?: string }> };
type Personne = { id: string; nom: string; prenom: string; telephone: string | null; piece_type: string; piece_numero: string | null; nb_visites: number; bloque: boolean; created_at: string; derniere_visite?: string | null; provenance?: string | null };
type Visite = { id: string; numero: number; jour: string; arrivee: string; depart: string | null; motif: string | null; personne_visitee: string | null; mode_arrivee: string; mode_depart: string | null; visiteur: Personne };

const aujourdhui = () => new Date().toISOString().slice(0, 10); // Lomé = UTC+0
const photo = (id: string) => `/api/visiteurs/image?v=${id}&t=photo`;
const nom = (p: Personne) => `${p.prenom} ${p.nom}`.trim();

/* =============================================
   VISITEURS & PORTAIL : arrivées et sorties en direct,
   contrôle des visages et registre des visiteurs
   ============================================= */
export default async function VisiteursPage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase } = await requireGestion("visiteurs");
  const vue = p.vue === "visages" || p.vue === "registre" ? p.vue : "jour";
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(p.jour ?? "") ? p.jour! : aujourdhui();
  const estAujourdhui = jour === aujourdhui();

  if (vue === "registre") return <Registre q={(p.q ?? "").trim()} supabase={supabase} />;

  const [{ data, error }, { count: oublis }] = await Promise.all([
    supabase.from("visites_portail")
      .select("id, numero, jour, arrivee, depart, motif, personne_visitee, mode_arrivee, mode_depart, visiteur:visiteurs(id, nom, prenom, telephone, piece_type, piece_numero, nb_visites, bloque, created_at)")
      .eq("jour", jour).order("arrivee", { ascending: false }).limit(500),
    supabase.from("visites_portail").select("id", { count: "exact", head: true }).is("depart", null).lt("jour", aujourdhui()),
  ]);
  const visites = (data ?? []) as unknown as Visite[];
  const presents = visites.filter((v) => !v.depart);
  const sortis = visites.filter((v) => v.depart);
  const nouveaux = visites.filter((v) => v.visiteur.created_at.slice(0, 10) === jour).length;
  const moyenne = sortis.length
    ? Math.round(sortis.reduce((t, v) => t + (new Date(v.depart!).getTime() - new Date(v.arrivee).getTime()), 0) / sortis.length / 60000)
    : 0;

  return (
    <>
      <div className="g-page-head">
        <h1>Visiteurs &amp; portail</h1>
        <p>Chaque visiteur scanne l&#39;affiche du portail : selfie, pièce d&#39;identité recto-verso, et son arrivée s&#39;affiche ici en direct. En repartant, il scanne de nouveau et la sortie est enregistrée.</p>
      </div>
      <OngletsVisiteurs actif={vue} />

      {error && <div className="form-error" role="alert">{error.message.includes("visites_portail") ? "Module visiteurs pas encore installé dans la base (migration à appliquer)." : error.message}</div>}

      <div className="vg-barre">
        <form className="vg-jour">
          {vue === "visages" && <input type="hidden" name="vue" value="visages" />}
          <label>Jour <input type="date" name="jour" defaultValue={jour} max={aujourdhui()} /></label>
          <button type="submit" className="btn-hero-ghost btn-sm">Afficher</button>
          {!estAujourdhui && <Link href={vue === "visages" ? "/gestion/visiteurs?vue=visages" : "/gestion/visiteurs"} className="g-link-btn">Aujourd&#39;hui</Link>}
        </form>
        {estAujourdhui && <RafraichirEnDirect tables={["visites_portail"]} label="Portail en direct" />}
      </div>

      {!!oublis && (
        <div className="g-card pt-alerte">
          <AlertTriangle size={18} />
          <p><b>{oublis} visite(s) des jours précédents</b> sans sortie enregistrée. Ouvrez le jour concerné pour enregistrer la sortie.</p>
        </div>
      )}

      <div className="g-stats">
        <div className="g-stat"><strong>{visites.length}</strong><span><LogIn size={14} /> Arrivées</span></div>
        <div className="g-stat vg-stat-presents"><strong>{presents.length}</strong><span><DoorOpen size={14} /> {estAujourdhui ? "Dans le centre maintenant" : "Sans sortie enregistrée"}</span></div>
        <div className="g-stat"><strong>{sortis.length}</strong><span><LogOut size={14} /> Sorties</span></div>
        <div className="g-stat"><strong>{nouveaux}</strong><span><UserPlus size={14} /> Nouveaux visiteurs</span></div>
        <div className="g-stat"><strong>{moyenne ? dureeVisite(new Date(0).toISOString(), new Date(moyenne * 60000).toISOString()) : "—"}</strong><span><Clock size={14} /> Durée moyenne</span></div>
      </div>

      {vue === "visages" ? (
        <div className="g-card">
          <div className="g-card-head"><h2>Visages du {new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "full", timeZone: "UTC" })}</h2></div>
          {visites.length === 0 ? <p className="g-empty">Aucun visiteur ce jour-là.</p> : (
            <div className="vg-visages">
              {visites.map((v) => (
                <Link key={v.id} href={`/gestion/visiteurs/${v.visiteur.id}`} className={`vg-visage ${v.depart ? "" : "is-dedans"} ${v.visiteur.bloque ? "is-bloque" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo(v.visiteur.id)} alt={nom(v.visiteur)} loading="lazy" />
                  <strong>{nom(v.visiteur)}</strong>
                  <span>{heureLome(v.arrivee)} → {v.depart ? heureLome(v.depart) : "dans le centre"}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="g-card">
          <div className="g-card-head"><h2><Users size={18} /> Visites ({visites.length})</h2></div>
          {visites.length === 0 ? <p className="g-empty">Aucune visite enregistrée ce jour-là. Imprimez l&#39;affiche du portail dans l&#39;onglet « Affiche QR du portail ».</p> : (
            <div className="g-table-wrap">
              <table className="g-table vg-table">
                <thead>
                  <tr><th>Visiteur</th><th>Pièce</th><th>Motif</th><th>Arrivée</th><th>Sortie</th><th>Durée</th><th /></tr>
                </thead>
                <tbody>
                  {visites.map((v) => (
                    <tr key={v.id} className={v.depart ? "" : "is-dedans"}>
                      <td>
                        <Link href={`/gestion/visiteurs/${v.visiteur.id}`} className="vg-personne">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photo(v.visiteur.id)} alt="" loading="lazy" />
                          <span>
                            <b>{nom(v.visiteur)}</b>
                            <small>{v.visiteur.telephone} · {v.visiteur.nb_visites > 1 ? `${v.visiteur.nb_visites}ᵉ visite` : "Nouveau"}{v.visiteur.bloque ? " · ⚠ à confirmer" : ""}</small>
                          </span>
                        </Link>
                      </td>
                      <td>{pieceLabel(v.visiteur.piece_type)}<small className="vg-sous">{v.visiteur.piece_numero}</small></td>
                      <td>{v.motif ?? "—"}{v.personne_visitee && <small className="vg-sous">{v.personne_visitee}</small>}</td>
                      <td><b>{heureLome(v.arrivee)}</b><small className="vg-sous">{v.mode_arrivee === "agent" ? "par un agent" : "par le visiteur"}</small></td>
                      <td>{v.depart ? <><b>{heureLome(v.depart)}</b><small className="vg-sous">{v.mode_depart === "gestion" ? "saisie gestion" : v.mode_depart === "agent" ? "par un agent" : "par le visiteur"}</small></> : <span className="vg-dedans">Dans le centre</span>}</td>
                      <td>{dureeVisite(v.arrivee, v.depart)}</td>
                      <td>
                        {!v.depart && (
                          <form action={enregistrerSortie} className="vg-sortie">
                            <input type="hidden" name="visite" value={v.id} />
                            {!estAujourdhui && <input type="time" name="heure" aria-label="Heure de sortie" defaultValue="17:00" />}
                            <button type="submit" className="btn-hero-ghost btn-sm"><LogOut size={14} /> Sortie</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/* Registre : tous les visiteurs déjà enregistrés, avec recherche */
async function Registre({ q, supabase }: { q: string; supabase: Awaited<ReturnType<typeof requireGestion>>["supabase"] }) {
  let req = supabase.from("visiteurs").select("id, nom, prenom, telephone, piece_type, piece_numero, nb_visites, bloque, created_at, derniere_visite, provenance")
    .order("derniere_visite", { ascending: false, nullsFirst: false }).limit(300);
  const s = q.replace(/[,()%*]/g, " ").trim();
  if (s) req = req.or(`nom.ilike.%${s}%,prenom.ilike.%${s}%,telephone.ilike.%${s}%,piece_numero.ilike.%${s.toUpperCase().replace(/[^A-Z0-9]/g, "")}%`);
  const { data } = await req;
  const liste = (data ?? []) as Personne[];
  return (
    <>
      <div className="g-page-head">
        <h1>Registre des visiteurs</h1>
        <p>Toutes les personnes déjà enregistrées au portail. Un visiteur connu n&#39;a plus qu&#39;à pointer son arrivée et sa sortie.</p>
      </div>
      <OngletsVisiteurs actif="registre" />
      <form className="vg-recherche">
        <input type="hidden" name="vue" value="registre" />
        <Search size={16} />
        <input type="search" name="q" defaultValue={q} placeholder="Nom, téléphone ou numéro de pièce…" />
        <button type="submit" className="btn-hero-ghost btn-sm">Rechercher</button>
      </form>
      <div className="g-card">
        <div className="g-card-head"><h2>{liste.length} visiteur(s)</h2></div>
        {liste.length === 0 ? <p className="g-empty">Aucun visiteur trouvé.</p> : (
          <div className="vg-visages">
            {liste.map((v) => (
              <Link key={v.id} href={`/gestion/visiteurs/${v.id}`} className={`vg-visage ${v.bloque ? "is-bloque" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo(v.id)} alt={nom(v)} loading="lazy" />
                <strong>{nom(v)}</strong>
                <span>{v.telephone}</span>
                <span>{v.nb_visites} visite(s){v.derniere_visite ? ` · ${new Date(v.derniere_visite).toLocaleDateString("fr-FR", { timeZone: "Africa/Lome" })}` : ""}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
