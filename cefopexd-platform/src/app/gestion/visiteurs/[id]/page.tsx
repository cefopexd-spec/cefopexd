import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, LogIn, LogOut, ShieldAlert, Trash2 } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { MOTIFS, dateLome, dureeVisite, heureLome, pieceLabel } from "@/lib/visiteurs";
import OngletsVisiteurs from "../Onglets";
import { basculerBlocage, enregistrerArrivee, enregistrerSortie, supprimerVisiteur } from "../actions";

export const metadata: Metadata = { title: "Fiche visiteur" };

type Props = { params: Promise<{ id: string }> };
type Visite = { id: string; numero: number; jour: string; arrivee: string; depart: string | null; motif: string | null; personne_visitee: string | null; mode_arrivee: string; mode_depart: string | null };

/* =============================================
   FICHE D'UN VISITEUR : selfie, pièce recto-verso, toutes ses visites
   ============================================= */
export default async function FicheVisiteur({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, role } = await requireGestion("visiteurs");
  const [{ data: v }, { data: visites }] = await Promise.all([
    supabase.from("visiteurs").select("*").eq("id", id).maybeSingle(),
    supabase.from("visites_portail").select("id, numero, jour, arrivee, depart, motif, personne_visitee, mode_arrivee, mode_depart").eq("visiteur_id", id).order("arrivee", { ascending: false }).limit(200),
  ]);
  if (!v) notFound();
  const liste = (visites ?? []) as Visite[];
  const enCours = liste.find((x) => !x.depart);
  const img = (t: string, dl = false) => `/api/visiteurs/image?v=${id}&t=${t}${dl ? "&dl=1" : ""}`;

  return (
    <>
      <div className="g-page-head">
        <Link href="/gestion/visiteurs" className="g-back"><ArrowLeft size={14} /> Visites du jour</Link>
        <h1>{v.prenom} {v.nom}</h1>
        <p>Enregistré le {dateLome(v.created_at)} · {v.nb_visites} visite(s){enCours ? ` · dans le centre depuis ${heureLome(enCours.arrivee)}` : ""}</p>
      </div>
      <OngletsVisiteurs actif="" />

      {v.bloque && (
        <div className="g-card pt-alerte"><ShieldAlert size={18} /><p><b>Entrée à confirmer par l&#39;accueil</b> : ce visiteur ne peut plus s&#39;enregistrer seul. {v.note}</p></div>
      )}

      <div className="vg-fiche">
        <div className="g-card vg-identite">
          {v.photo_cle ? (
            <a href={img("photo")} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img("photo")} alt={`Selfie de ${v.prenom} ${v.nom}`} className="vg-selfie" />
            </a>
          ) : <div className="vg-selfie" />}
          <dl className="vg-infos">
            <dt>Nom</dt><dd><b>{v.nom}</b></dd>
            <dt>Prénom(s)</dt><dd>{v.prenom}</dd>
            <dt>Téléphone</dt><dd><a href={`tel:${v.telephone}`}>{v.telephone}</a></dd>
            <dt>Pièce</dt><dd>{pieceLabel(v.piece_type)}</dd>
            <dt>N° de pièce</dt><dd><b>{v.piece_numero}</b></dd>
            {v.provenance && <><dt>De la part de</dt><dd>{v.provenance}</dd></>}
          </dl>
        </div>
        <div className="g-card vg-pieces">
          {(["recto", "verso"] as const).map((t) => (
            <figure key={t}>
              {v[`${t}_cle`] ? (
                <a href={img(t)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img(t)} alt={`Pièce d'identité ${t}`} />
                </a>
              ) : <div className="vg-piece-vide">Pas de photo</div>}
              <figcaption>{t === "recto" ? "Recto" : "Verso"} {v[`${t}_cle`] && <a href={img(t, true)}><Download size={13} /> Télécharger</a>}</figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="g-card">
        <div className="g-card-head">
          <h2>Visites ({liste.length})</h2>
          {enCours ? (
            <form action={enregistrerSortie}>
              <input type="hidden" name="visite" value={enCours.id} />
              <button type="submit" className="btn-hero-primary btn-sm"><LogOut size={14} /> Enregistrer la sortie maintenant</button>
            </form>
          ) : (
            <form action={enregistrerArrivee} className="vg-arrivee">
              <input type="hidden" name="visiteur" value={id} />
              <select name="motif" aria-label="Motif">{MOTIFS.map((m) => <option key={m}>{m}</option>)}</select>
              <button type="submit" className="btn-hero-ghost btn-sm"><LogIn size={14} /> Enregistrer une arrivée</button>
            </form>
          )}
        </div>
        <div className="g-table-wrap">
          <table className="g-table">
            <thead><tr><th>N°</th><th>Date</th><th>Arrivée</th><th>Sortie</th><th>Durée</th><th>Motif</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id}>
                  <td>V-{String(x.numero).padStart(5, "0")}</td>
                  <td><Link href={`/gestion/visiteurs?jour=${x.jour}`}>{new Date(`${x.jour}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</Link></td>
                  <td>{heureLome(x.arrivee)}</td>
                  <td>{x.depart ? heureLome(x.depart) : <span className="vg-dedans">Dans le centre</span>}</td>
                  <td>{dureeVisite(x.arrivee, x.depart)}</td>
                  <td>{x.motif ?? "—"}{x.personne_visitee ? ` · ${x.personne_visitee}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <details className="g-card">
        <summary><ShieldAlert size={15} /> Signaler ce visiteur (entrée à confirmer par l&#39;accueil)</summary>
        <form action={basculerBlocage} className="g-form">
          <input type="hidden" name="visiteur" value={id} />
          <input type="hidden" name="bloque" value={v.bloque ? "0" : "1"} />
          {!v.bloque && <label>Raison (visible par le personnel)<input name="note" defaultValue={v.note ?? ""} /></label>}
          <button type="submit" className="btn-hero-ghost btn-sm">{v.bloque ? "Lever le signalement" : "Signaler : l'accueil devra confirmer son entrée"}</button>
        </form>
      </details>

      {(role === "dg" || role === "admin") && (
        <details className="g-card">
          <summary><Trash2 size={15} /> Supprimer ce visiteur</summary>
          <form action={supprimerVisiteur} className="g-form">
            <input type="hidden" name="visiteur" value={id} />
            <label className="g-check"><input type="checkbox" required /> Je confirme : la fiche, les photos et toutes les visites seront effacées.</label>
            <button type="submit" className="btn-hero-ghost btn-sm g-danger">Supprimer définitivement</button>
          </form>
        </details>
      )}
    </>
  );
}
