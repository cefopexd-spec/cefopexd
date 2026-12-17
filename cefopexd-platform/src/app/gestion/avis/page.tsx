import type { Metadata } from "next";
import Link from "next/link";
import { Eye, EyeOff, Star, Trash2 } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { requireGestion } from "@/lib/session";
import { dateHeure } from "@/lib/roles";
import { modererAvis } from "./actions";

export const metadata: Metadata = { title: "Avis et commentaires" };

type Props = { searchParams: Promise<{ statut?: string; cible?: string }> };
type Avis = { id: string; created_at: string; nom: string; qualite: string | null; cible: string; note: number; commentaire: string | null; statut: string; reponse: string | null; profil_id: string | null };

const CIBLES: Record<string, string> = { site: "Le site", application: "L'application", "cefopexd-live": "CeFoPExD Visio", formation: "Une formation", centre: "Le centre" };
const etoiles = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/* =============================================
   AVIS ET COMMENTAIRES REÇUS (direction) : tout ce que les internautes déposent sur le site,
   publication, masquage, réponse officielle du centre
   ============================================= */
export default async function AvisGestion({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase } = await requireGestion("avis");
  let q = supabase.from("avis").select("*").neq("statut", "supprime").order("created_at", { ascending: false }).limit(300);
  if (p.statut === "publie" || p.statut === "masque") q = q.eq("statut", p.statut);
  if (p.cible && CIBLES[p.cible]) q = q.eq("cible", p.cible);
  const { data, error } = await q;
  const avis = (data ?? []) as Avis[];
  const moyenne = avis.length ? (avis.reduce((s, a) => s + a.note, 0) / avis.length).toFixed(1) : "—";

  return (
    <>
      <div className="g-page-head">
        <h1>Avis et commentaires</h1>
        <p>Les avis déposés par les visiteurs, apprenants et parents sur la page publique <Link href="/avis">Avis</Link>. Chaque nouvel avis vous est notifié.</p>
      </div>
      {error && <div className="form-error" role="alert">{error.message}</div>}
      <div className="g-stats">
        <div className="g-stat"><strong>{moyenne}</strong><span>Note moyenne</span></div>
        <div className="g-stat"><strong>{avis.length}</strong><span>Avis affichés</span></div>
        <div className="g-stat is-ko"><strong>{avis.filter((a) => a.note <= 2).length}</strong><span>Avis négatifs (1-2 ★)</span></div>
        <div className="g-stat"><strong>{avis.filter((a) => !a.reponse).length}</strong><span>Sans réponse</span></div>
      </div>
      <form className="g-search">
        <select name="statut" defaultValue={p.statut ?? ""}><option value="">Tous</option><option value="publie">Publiés</option><option value="masque">Masqués</option></select>
        <select name="cible" defaultValue={p.cible ?? ""}><option value="">Tous les sujets</option>{Object.entries(CIBLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button type="submit" className="btn-hero-primary btn-sm">Filtrer</button>
      </form>

      {avis.length === 0 && <div className="g-card"><p className="g-empty">Aucun avis pour le moment.</p></div>}
      <div className="av-liste">
        {avis.map((a) => (
          <article key={a.id} className={`g-card av-carte ${a.statut === "masque" ? "is-masque" : ""}`}>
            <header>
              <span className="av-etoiles" aria-label={`${a.note} sur 5`}>{etoiles(a.note)}</span>
              <strong>{a.nom}</strong>{a.qualite && <small>{a.qualite}</small>}
              <span className="av-cible">{CIBLES[a.cible] ?? a.cible}</span>
              <time>{dateHeure(a.created_at)}</time>
              {a.statut === "masque" && <span className="statut is-ko">Masqué</span>}
            </header>
            {a.commentaire && <p>{a.commentaire}</p>}
            <ActionForm action={modererAvis} submitLabel="Publier la réponse du centre" className="g-form av-reponse" submitClassName="btn-hero-primary btn-sm">
              <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="repondre" />
              <textarea name="reponse" rows={2} defaultValue={a.reponse ?? ""} placeholder="Répondre au nom du CeFoPExD (visible sous l'avis)…" maxLength={2000} />
            </ActionForm>
            <div className="g-actions">
              <ActionForm action={modererAvis} submitLabel={a.statut === "masque" ? "Publier" : "Masquer"} className="g-inline-action" submitClassName="btn-hero-ghost btn-sm">
                <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value={a.statut === "masque" ? "publier" : "masquer"} />
                {a.statut === "masque" ? <Eye size={14} /> : <EyeOff size={14} />}
              </ActionForm>
              <ActionForm action={modererAvis} submitLabel="Supprimer" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                <input type="hidden" name="id" value={a.id} /><input type="hidden" name="action" value="supprimer" /><Trash2 size={14} />
              </ActionForm>
            </div>
          </article>
        ))}
      </div>
      <p className="field-hint"><Star size={13} /> Les avis masqués ou supprimés n&#39;apparaissent plus sur le site public.</p>
    </>
  );
}
