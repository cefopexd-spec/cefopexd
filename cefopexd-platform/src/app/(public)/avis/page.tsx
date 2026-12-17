import type { Metadata } from "next";
import { MessageSquareQuote, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import FormAvis from "./FormAvis";

export const metadata: Metadata = {
  title: "Avis et témoignages",
  description: "Ce que les apprenants, les parents et les visiteurs pensent du CeFoPExD, de son site et de ses applications. Donnez votre avis.",
};
export const revalidate = 300;

type Avis = { id: string; created_at: string; nom: string; qualite: string | null; cible: string; note: number; commentaire: string | null; reponse: string | null };
type Resume = { total: number; moyenne: number; repartition: Record<string, number> };
const CIBLES: Record<string, string> = { site: "Le site", application: "L'application", "cefopexd-live": "CeFoPExD Visio", formation: "Une formation", centre: "Le centre" };

/* =============================================
   AVIS ET TÉMOIGNAGES (public) : lire les avis, donner le sien
   ============================================= */
export default async function AvisPage() {
  const supabase = await createClient();
  const [{ data }, { data: resume }] = await Promise.all([
    supabase.from("avis").select("id, created_at, nom, qualite, cible, note, commentaire, reponse").eq("statut", "publie").order("created_at", { ascending: false }).limit(60),
    supabase.rpc("resume_avis"),
  ]);
  const avis = (data ?? []) as Avis[];
  const r = (resume ?? { total: 0, moyenne: 0, repartition: {} }) as Resume;

  return (
    <main className="av-page">
      <section className="av-hero">
        <span className="av-kicker"><MessageSquareQuote size={16} /> Avis et témoignages</span>
        <h1>Votre avis compte pour le CeFoPExD</h1>
        <p>Apprenants, parents, partenaires et visiteurs : dites-nous ce que vous pensez du centre, de nos formations, du site et de nos applications.</p>
      </section>

      <div className="av-grille">
        <aside className="av-resume">
          <strong className="av-moyenne">{r.total ? Number(r.moyenne).toFixed(1) : "—"}</strong>
          <span className="av-etoiles av-etoiles-grand" aria-label={`${r.moyenne} sur 5`}>{"★".repeat(Math.round(r.moyenne))}{"☆".repeat(5 - Math.round(r.moyenne))}</span>
          <small>{r.total} avis</small>
          <ul>
            {[5, 4, 3, 2, 1].map((n) => {
              const c = r.repartition?.[String(n)] ?? 0;
              return (
                <li key={n}><span>{n} <Star size={11} /></span><i><b style={{ width: `${r.total ? (c / r.total) * 100 : 0}%` }} /></i><em>{c}</em></li>
              );
            })}
          </ul>
          <FormAvis />
        </aside>

        <section className="av-liste" aria-label="Avis publiés">
          {avis.length === 0 && <p className="av-vide">Soyez le premier à donner votre avis.</p>}
          {avis.map((a) => (
            <article key={a.id} className="av-carte">
              <header>
                <span className="av-avatar">{a.nom.charAt(0).toUpperCase()}</span>
                <div><strong>{a.nom}</strong><small>{[a.qualite, CIBLES[a.cible]].filter(Boolean).join(" · ")}</small></div>
                <span className="av-etoiles" aria-label={`${a.note} sur 5`}>{"★".repeat(a.note)}{"☆".repeat(5 - a.note)}</span>
              </header>
              {a.commentaire && <p>{a.commentaire}</p>}
              <time>{new Date(a.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</time>
              {a.reponse && <div className="av-reponse-centre"><strong>Réponse du CeFoPExD</strong><p>{a.reponse}</p></div>}
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
