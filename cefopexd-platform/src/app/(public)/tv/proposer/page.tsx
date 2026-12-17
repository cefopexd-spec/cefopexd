import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { nomComplet, requireProfil } from "@/lib/session";
import { CHAMPS_CONTENU, STATUTS_TV, type ContenuTV } from "@/lib/tv";
import FormOeuvre from "./FormOeuvre";

export const metadata: Metadata = { title: "Proposer une œuvre — CeFoPExD TV" };

/* =============================================
   CEFOPEXD TV : un apprenant propose sa vidéo ou son œuvre ; le centre la valide avant publication
   ============================================= */
export default async function ProposerPage() {
  const { supabase, user, profil } = await requireProfil("/tv/proposer");
  if (profil.statut !== "valide") redirect("/tv");
  const [{ data: filieres }, { data: miennes }] = await Promise.all([
    supabase.from("filieres").select("nom").eq("active", true).order("nom"),
    supabase.from("tv_contenus").select(CHAMPS_CONTENU).eq("auteur_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  return (
    <main className="tv-main tv-etroit">
      <Link href="/tv" className="tv-retour"><ArrowLeft size={16} /> CeFoPExD TV</Link>
      <section className="g-card tv-proposer-carte">
        <h1>Proposer mon œuvre</h1>
        <p>Vidéo de projet, réalisation d&#39;atelier, photo d&#39;une œuvre : envoyez-la au centre. Après validation, elle est diffusée sur CeFoPExD TV dans « Œuvres des étudiants », avec votre nom.</p>
        <FormOeuvre nom={nomComplet(profil)} filieres={(filieres ?? []).map((f) => f.nom)} />
      </section>
      {(miennes ?? []).length > 0 && (
        <section className="g-card">
          <h2>Mes propositions</h2>
          <ul className="tv-miennes">
            {((miennes ?? []) as ContenuTV[]).map((c) => (
              <li key={c.id}>
                <span>{c.titre}</span>
                <span className={`g-badge ${STATUTS_TV[c.statut]?.className ?? ""}`}>{STATUTS_TV[c.statut]?.label ?? c.statut}</span>
                {c.statut === "publie" && <Link href={`/tv?v=${c.id}`}>Voir</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
