import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, KeyRound, Radio, Video } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale from "@/components/HeureLocale";
import RafraichirEnDirect from "@/components/RafraichirEnDirect";
import { requireGestion } from "@/lib/session";
import { STATUTS_SESSION, TYPES_SESSION, dateHeure } from "@/lib/roles";
import { livekitConfig, salleService } from "@/lib/livekit";
import { r2Config } from "@/lib/stockage";
import { basculerCle, genererCles } from "./actions";

export const metadata: Metadata = { title: "Classe virtuelle" };

type Props = { searchParams: Promise<{ periode?: string }> };

/* =============================================
   VUE GLOBALE DE LA CLASSE VIRTUELLE
   Salles ouvertes en ce moment, programme, assiduité en ligne, clés d'accès
   ============================================= */
export default async function GestionClassesPage({ searchParams }: Props) {
  const { periode } = await searchParams;
  const { supabase, role } = await requireGestion("classes");
  const jours = periode === "30" ? 30 : periode === "90" ? 90 : 7;
  const depuis = new Date(Date.now() - jours * 86400000).toISOString();
  const jusqua = new Date(Date.now() + 30 * 86400000).toISOString();
  const peutCles = ["dg", "admin", "pedagogique", "secretaire"].includes(role);

  const [{ data: sessions }, { data: presences }, { data: filieres }, { data: cles }, salles] = await Promise.all([
    supabase.from("sessions_live").select("id, titre, type, statut, debut, duree_min, salle, acces, animateur_nom, filieres(nom)").gte("debut", depuis).lte("debut", jusqua).order("debut", { ascending: false }),
    supabase.from("session_presences").select("session_id, identite, entree, sortie").gte("entree", depuis),
    supabase.from("filieres").select("id, nom").order("nom"),
    peutCles ? supabase.from("cles_acces").select("id, code, libelle, portee, utilisations, max_utilisations, expire_le, actif, created_at, filieres(nom), sessions_live(titre)").order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
    salleService()?.listRooms().catch(() => []) ?? Promise.resolve([]),
  ]);
  const liste = (sessions ?? []) as unknown as { id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; salle: string; acces: string; animateur_nom: string | null; filieres: { nom: string } | null }[];
  const ouvertes = new Map((salles ?? []).map((r) => [r.name, r.numParticipants]));
  const enDirect = liste.filter((s) => ouvertes.has(s.salle) || s.statut === "en_direct");
  const participantsTotal = [...ouvertes.values()].reduce((a, b) => a + b, 0);
  const passees = liste.filter((s) => new Date(s.debut).getTime() < Date.now());
  const parSession = new Map<string, Set<string>>();
  let minutes = 0;
  for (const p of presences ?? []) {
    parSession.set(p.session_id, (parSession.get(p.session_id) ?? new Set()).add(p.identite));
    minutes += Math.max(0, ((p.sortie ? new Date(p.sortie).getTime() : Date.now()) - new Date(p.entree).getTime()) / 60000);
  }
  const aVenir = liste.filter((s) => s.statut === "programmee" && new Date(s.debut).getTime() > Date.now()).reverse();

  return (
    <>
      <div className="g-page-head">
        <h1>Classe virtuelle — vue globale</h1>
        <p>Tout ce qui se passe en ligne : salles ouvertes et participants en direct, programme des cours, réunions et événements, assiduité en ligne et clés d&#39;accès.</p>
        <div className="g-actions">
          <Link href="/classe/programmer" className="btn-hero-red btn-sm"><CalendarPlus size={15} /> Programmer une session</Link>
          <Link href="/classe" className="btn-hero-ghost btn-sm"><Video size={15} /> Ouvrir la classe virtuelle</Link>
          <RafraichirEnDirect tables={["sessions_live", "session_presences"]} />
        </div>
      </div>

      {(!livekitConfig() || !r2Config()) && (
        <div className="form-error" role="alert">
          {!livekitConfig() && "Vidéo inactive : ajoutez LIVEKIT_URL, LIVEKIT_API_KEY et LIVEKIT_API_SECRET dans Vercel. "}
          {!r2Config() && "Cloudflare R2 non configuré : les fichiers vont dans Supabase (50 Mo max) et l'enregistrement des cours est désactivé."}
        </div>
      )}

      <div className="g-stats">
        <div className="g-stat is-live"><strong>{enDirect.length}</strong><span>Salles en direct</span></div>
        <div className="g-stat"><strong>{participantsTotal}</strong><span>Personnes connectées</span></div>
        <div className="g-stat"><strong>{aVenir.length}</strong><span>Sessions à venir (30 j)</span></div>
        <div className="g-stat"><strong>{passees.length}</strong><span>Sessions ({jours} derniers jours)</span></div>
        <div className="g-stat"><strong>{Math.round(minutes / 60)} h</strong><span>Temps de présence en ligne</span></div>
      </div>

      {enDirect.length > 0 && (
        <section className="g-card">
          <div className="g-card-head"><h2><Radio size={18} /> En direct maintenant</h2></div>
          <ul className="g-todo">
            {enDirect.map((s) => (
              <li key={s.id}>
                <Link href={`/classe/${s.id}`}>
                  <span className="g-count is-hot">{ouvertes.get(s.salle) ?? 0}</span>
                  <span>{s.titre}<br /><small>{TYPES_SESSION[s.type]} · {s.animateur_nom ?? "Animateur"}{s.filieres?.nom ? ` · ${s.filieres.nom}` : ""}</small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="g-card">
        <div className="g-card-head">
          <h2>Programme et historique</h2>
          <form className="g-search"><select name="periode" defaultValue={String(jours)}><option value="7">7 derniers jours</option><option value="30">30 jours</option><option value="90">90 jours</option></select><button className="btn-hero-ghost btn-sm" type="submit">Afficher</button></form>
        </div>
        <div className="g-table-wrap">
          <table className="g-table g-table-compact">
            <thead><tr><th>Date</th><th>Session</th><th>Type</th><th>Animateur</th><th>Filière</th><th>Statut</th><th>Participants</th></tr></thead>
            <tbody>
              {liste.length === 0 && <tr><td colSpan={7} className="g-empty">Aucune session sur la période.</td></tr>}
              {liste.map((s) => (
                <tr key={s.id}>
                  <td><HeureLocale iso={s.debut} /></td>
                  <td><Link href={`/classe/${s.id}`}><strong>{s.titre}</strong></Link></td>
                  <td>{TYPES_SESSION[s.type]}</td>
                  <td>{s.animateur_nom ?? "—"}</td>
                  <td>{s.filieres?.nom ?? "—"}</td>
                  <td><span className={`g-status ${STATUTS_SESSION[s.statut]?.className}`}>{STATUTS_SESSION[s.statut]?.label}</span></td>
                  <td>{ouvertes.has(s.salle) ? `${ouvertes.get(s.salle)} en ligne` : parSession.get(s.id)?.size ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {peutCles && (
        <section className="g-card">
          <div className="g-card-head"><h2><KeyRound size={18} /> Clés d&#39;accès aux formations en ligne</h2></div>
          <ActionForm action={genererCles} submitLabel="Générer les clés" className="g-form" submitClassName="btn-hero-primary btn-sm">
            <div className="form-grid g-inline-form">
              <label className="field"><span>Ouvre l&#39;accès à</span>
                <select name="portee" defaultValue="filiere">
                  <option value="filiere">Une filière (tous ses cours en ligne)</option>
                  <option value="session">Une session précise</option>
                  <option value="toutes">Toutes les formations en ligne</option>
                </select>
              </label>
              <label className="field"><span>Filière</span>
                <select name="filiere_id"><option value="">—</option>{(filieres ?? []).map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}</select>
              </label>
              <label className="field"><span>Session</span>
                <select name="session_id"><option value="">—</option>{aVenir.map((s) => <option key={s.id} value={s.id}>{s.titre}</option>)}</select>
              </label>
              <label className="field"><span>Nombre de clés</span><input type="number" name="nombre" min={1} max={200} defaultValue={1} /></label>
              <label className="field"><span>Utilisations par clé</span><input type="number" name="max_utilisations" min={1} defaultValue={1} placeholder="illimité si vide" /></label>
              <label className="field"><span>Expire le (facultatif)</span><input type="date" name="expire_le" /></label>
              <label className="field field-full"><span>Libellé (pour vous retrouver)</span><input name="libelle" placeholder="Ex. : Promotion en ligne mars 2027" /></label>
            </div>
          </ActionForm>
          <div className="g-table-wrap" style={{ marginTop: 14 }}>
            <table className="g-table g-table-compact">
              <thead><tr><th>Code</th><th>Accès</th><th>Libellé</th><th>Utilisations</th><th>Expiration</th><th>État</th><th></th></tr></thead>
              <tbody>
                {((cles ?? []) as unknown as { id: string; code: string; libelle: string | null; portee: string; utilisations: number; max_utilisations: number | null; expire_le: string | null; actif: boolean; filieres: { nom: string } | null; sessions_live: { titre: string } | null }[]).map((c) => (
                  <tr key={c.id}>
                    <td><span className="g-ref">{c.code}</span></td>
                    <td>{c.portee === "toutes" ? "Toutes les formations" : c.portee === "filiere" ? c.filieres?.nom : c.sessions_live?.titre}</td>
                    <td>{c.libelle ?? ""}</td>
                    <td>{c.utilisations}{c.max_utilisations ? ` / ${c.max_utilisations}` : ""}</td>
                    <td>{c.expire_le ? dateHeure(c.expire_le).slice(0, 10) : "—"}</td>
                    <td><span className={`g-status ${c.actif ? "is-ok" : "is-ko"}`}>{c.actif ? "Active" : "Désactivée"}</span></td>
                    <td>
                      <ActionForm action={basculerCle} submitLabel={c.actif ? "Désactiver" : "Réactiver"} className="g-inline-action" submitClassName="g-link-btn">
                        <input type="hidden" name="id" value={c.id} /><input type="hidden" name="actif" value={c.actif ? "0" : "1"} />
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
