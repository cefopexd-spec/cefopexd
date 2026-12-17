import type { Metadata } from "next";
import Link from "next/link";
import { Clapperboard, ExternalLink, Eye, Radio, Upload } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { requireGestion } from "@/lib/session";
import { dateHeure } from "@/lib/roles";
import { CATEGORIES_TV, CHAMPS_CONTENU, ETIQUETTES, STATUTS_TV, sourceContenu, texteDureeTV, dureeComposition, type ContenuTV, type MessageBandeau } from "@/lib/tv";
import { basculerDiffusion, majBandeau, majContenu } from "./actions";

export const metadata: Metadata = { title: "CeFoPExD TV" };
type Props = { searchParams: Promise<{ onglet?: string; statut?: string }> };

/* =============================================
   GESTION DE CEFOPEXD TV : production, validation des œuvres, étiquettes, bandeau, directs
   ============================================= */
export default async function GestionTV({ searchParams }: Props) {
  const p = await searchParams;
  const onglet = p.onglet === "bandeau" || p.onglet === "directs" ? p.onglet : "contenus";
  const { supabase, role, user } = await requireGestion("tv");
  // Direction et administrateur publient ; webmaster et secrétariat produisent et soumettent à la validation
  const publieur = ["dg", "admin"].includes(role);
  const moi = user?.id;

  let q = supabase.from("tv_contenus").select(CHAMPS_CONTENU).order("statut").order("ordre", { ascending: false }).order("created_at", { ascending: false }).limit(300);
  if (p.statut && STATUTS_TV[p.statut]) q = q.eq("statut", p.statut);
  const [{ data: contenus, error }, { data: bandeau }, { data: sessions }, { count: attente }] = await Promise.all([
    q,
    supabase.from("tv_bandeau").select("id, texte, position, lien, actif, ordre, fin").order("position").order("ordre", { ascending: false }),
    supabase.from("sessions_live").select("id, titre, debut, statut, acces, diffuser_tv, code").eq("acces", "public").in("statut", ["programmee", "en_direct"]).order("debut").limit(50),
    supabase.from("tv_contenus").select("id", { count: "exact", head: true }).eq("statut", "en_attente"),
  ]);
  const liste = (contenus ?? []) as ContenuTV[];
  const messages = (bandeau ?? []) as MessageBandeau[];

  return (
    <>
      <div className="g-page-head">
        <h1>CeFoPExD TV</h1>
        <p>La chaîne du centre sur <Link href="/tv" target="_blank">cefopexd.com/tv <ExternalLink size={12} /></Link> : vidéos produites ici à partir de textes et d&#39;images, vidéos importées, œuvres des étudiants, bandeau défilant et directs des événements publics.</p>
      </div>
      {!publieur && (
        <p className="form-notice"><strong>Production soumise à validation :</strong> vos vidéos sont envoyées au Directeur Général, qui les valide avant leur diffusion sur la chaîne.</p>
      )}
      <div className="g-tv-actions">
        <Link href="/gestion/tv/studio" className="btn-hero-red"><Clapperboard size={17} /> Produire une vidéo</Link>
        <Link href="/gestion/tv/studio?mode=import" className="btn-hero-primary"><Upload size={17} /> Importer une vidéo ou une image</Link>
        <Link href="/tv" target="_blank" className="btn-hero-ghost"><Eye size={17} /> Voir la chaîne</Link>
      </div>
      <nav className="g-tabs" aria-label="CeFoPExD TV">
        <Link href="/gestion/tv" className={onglet === "contenus" ? "is-active" : ""}>Contenus ({liste.length})</Link>
        <Link href="/gestion/tv?statut=en_attente" className={p.statut === "en_attente" ? "is-active" : ""}>Œuvres à valider ({attente ?? 0})</Link>
        <Link href="/gestion/tv?onglet=bandeau" className={onglet === "bandeau" ? "is-active" : ""}>Bandeau défilant ({messages.length})</Link>
        <Link href="/gestion/tv?onglet=directs" className={onglet === "directs" ? "is-active" : ""}>Directs sur la TV</Link>
      </nav>
      {error && <div className="form-error" role="alert">{error.message}</div>}

      {onglet === "contenus" && (
        <div className="g-tv-liste">
          {liste.length === 0 && <div className="g-card"><p className="g-empty">Aucun contenu.</p></div>}
          {liste.map((c) => {
            const image = c.miniature || c.composition?.scenes?.[0]?.image || (c.type === "image" ? sourceContenu(c) : null);
            return (
              <article key={c.id} className={`g-card g-tv-carte ${c.statut === "masque" ? "is-masque" : ""}`}>
                <div className="g-tv-mini">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {image ? <img src={image} alt="" /> : <Clapperboard size={26} />}
                  {c.etiquette && <em className={`tv-etiquette ${ETIQUETTES[c.etiquette].className}`}>{ETIQUETTES[c.etiquette].label}</em>}
                </div>
                <div className="g-tv-corps">
                  <header>
                    <strong>{c.titre}</strong>
                    <span className={`g-badge ${STATUTS_TV[c.statut]?.className ?? ""}`}>{STATUTS_TV[c.statut]?.label}</span>
                  </header>
                  <small>
                    {[c.type === "composition" ? "Vidéo produite" : c.type === "video" ? "Vidéo importée" : "Image",
                      CATEGORIES_TV[c.categorie], c.auteur_nom, c.filiere,
                      texteDureeTV(c.type === "composition" ? dureeComposition(c.composition) : c.duree_s),
                      `${c.vues} vues`, dateHeure(c.created_at)].filter(Boolean).join(" · ")}
                  </small>
                  {c.description && <p>{c.description}</p>}
                  <div className="g-actions">
                    {publieur && c.statut !== "publie" && (
                      <ActionForm action={majContenu} submitLabel={c.statut === "en_attente" ? "Valider et publier" : "Publier"} className="g-inline-action" submitClassName="btn-hero-primary btn-sm">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="publier" />
                      </ActionForm>
                    )}
                    {!publieur && c.auteur_id === moi && c.statut === "brouillon" && (
                      <ActionForm action={majContenu} submitLabel="Soumettre à la validation du DG" className="g-inline-action" submitClassName="btn-hero-primary btn-sm">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="soumettre" />
                      </ActionForm>
                    )}
                    {publieur && c.statut === "publie" && (
                      <ActionForm action={majContenu} submitLabel="Masquer" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="masquer" />
                      </ActionForm>
                    )}
                    {(publieur || (c.auteur_id === moi && c.statut !== "publie")) && <Link href={`/gestion/tv/studio?id=${c.id}`} className="btn-hero-ghost btn-sm">Modifier</Link>}
                    {c.statut === "publie" && <Link href={`/tv?v=${c.id}`} target="_blank" className="btn-hero-ghost btn-sm">Voir</Link>}
                    {c.fichier_cle && <a href={sourceContenu(c) ?? "#"} target="_blank" rel="noreferrer" className="btn-hero-ghost btn-sm">Fichier</a>}
                    {(publieur || (c.auteur_id === moi && c.statut !== "publie")) && (
                      <ActionForm action={majContenu} submitLabel="Supprimer" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="supprimer" />
                      </ActionForm>
                    )}
                  </div>
                  {publieur && <ActionForm action={majContenu} submitLabel="Enregistrer" className="g-tv-reglages" submitClassName="btn-hero-ghost btn-sm">
                    <input type="hidden" name="id" value={c.id} /><input type="hidden" name="action" value="reglages" />
                    <label><span>Étiquette</span>
                      <select name="etiquette" defaultValue={c.etiquette ?? ""}><option value="">Aucune</option>{Object.entries(ETIQUETTES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
                    </label>
                    <label><span>Rubrique</span>
                      <select name="categorie" defaultValue={c.categorie}>{Object.entries(CATEGORIES_TV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    </label>
                    <label><span>Priorité</span><input type="number" name="ordre" defaultValue={c.ordre} min={-999} max={999} /></label>
                  </ActionForm>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {onglet === "bandeau" && (
        <>
          {publieur && <ActionForm action={majBandeau} submitLabel="Ajouter au bandeau" className="g-card g-form" submitClassName="btn-hero-primary">
            <h2 className="form-section-title">Nouveau message défilant</h2>
            <div className="form-grid">
              <label className="field field-full"><span>Message *</span><input name="texte" required maxLength={300} placeholder="Ex. : Journée portes ouvertes le samedi 10 janvier à 9 h" /></label>
              <label className="field"><span>Position</span><select name="position" defaultValue="bas"><option value="bas">En bas de l&#39;écran</option><option value="haut">En haut de l&#39;écran</option></select></label>
              <label className="field"><span>Lien (facultatif)</span><input name="lien" placeholder="/inscription ou https://…" /></label>
              <label className="field"><span>Priorité</span><input type="number" name="ordre" defaultValue={0} /></label>
              <label className="field"><span>Retirer automatiquement le</span><input type="datetime-local" name="fin" /></label>
            </div>
          </ActionForm>}
          <div className="g-card">
            <table className="g-table">
              <thead><tr><th>Message</th><th>Position</th><th>Fin</th><th>État</th><th /></tr></thead>
              <tbody>
                {messages.map((m) => (
                  <tr key={m.id}>
                    <td>{m.texte}{m.lien && <small className="g-muted"> → {m.lien}</small>}</td>
                    <td>{m.position === "haut" ? "En haut" : "En bas"}</td>
                    <td>{m.fin ? dateHeure(m.fin) : "—"}</td>
                    <td>{!publieur ? (m.actif ? "Actif" : "Inactif") : (
                      <ActionForm action={majBandeau} submitLabel={m.actif ? "Actif · désactiver" : "Inactif · activer"} className="g-inline-action" submitClassName="btn-hero-ghost btn-sm">
                        <input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="basculer" /><input type="hidden" name="actif" value={m.actif ? "0" : "1"} />
                      </ActionForm>
                    )}</td>
                    <td>{publieur && (
                      <ActionForm action={majBandeau} submitLabel="Supprimer" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                        <input type="hidden" name="id" value={m.id} /><input type="hidden" name="action" value="supprimer" />
                      </ActionForm>
                    )}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {onglet === "directs" && (
        <div className="g-card">
          <h2 className="form-section-title"><Radio size={18} /> Diffuser un événement public en direct sur la TV</h2>
          <p className="field-hint">Les événements et conférences au <strong>lien public</strong> peuvent être diffusés : les spectateurs regardent sur cefopexd.com/tv sans compte ni formulaire, et n&#39;apparaissent pas dans la salle. Pour en créer un : <Link href="/classe/programmer?type=evenement">programmer un événement</Link> avec un lien public.</p>
          {(sessions ?? []).length === 0 && <p className="g-empty">Aucun événement public programmé.</p>}
          <table className="g-table">
            <tbody>
              {(sessions ?? []).map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.titre}</strong><br /><small className="g-muted">{dateHeure(s.debut)} · code {s.code}{s.statut === "en_direct" ? " · EN DIRECT" : ""}</small></td>
                  <td>{!publieur ? (s.diffuser_tv ? "Diffusé sur la TV" : "Non diffusé") : (
                    <ActionForm action={basculerDiffusion} submitLabel={s.diffuser_tv ? "Diffusé sur la TV · retirer" : "Diffuser sur la TV"} className="g-inline-action" submitClassName={s.diffuser_tv ? "btn-hero-ghost btn-sm" : "btn-hero-red btn-sm"}>
                      <input type="hidden" name="id" value={s.id} /><input type="hidden" name="diffuser" value={s.diffuser_tv ? "0" : "1"} />
                    </ActionForm>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
