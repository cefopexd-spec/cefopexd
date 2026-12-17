import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { getSession } from "@/lib/session";
import { TYPES_SESSION } from "@/lib/roles";
import CarteLive, { SELECT_LIVE, ilYaHeures, instant, type SessionLive } from "../CarteLive";

export const metadata = { title: "Agenda des sessions" };
type Props = { searchParams: Promise<{ type?: string }> };

const TITRES: Record<string, string> = {
  cours: "Cours en ligne", reunion: "Réunions", evenement: "Conférences & colloques", direct: "Directs",
};

/* =============================================
   CEFOPEXD LIVE — AGENDA : sessions en direct et à venir, jour par jour
   ============================================= */
export default async function AgendaPage({ searchParams }: Props) {
  const { type } = await searchParams;
  const { supabase, user } = await getSession();
  if (!user) redirect("/connexion?next=/visio/agenda");
  let requete = supabase.from("sessions_live").select(SELECT_LIVE).in("statut", ["programmee", "en_direct"])
    .gte("debut", ilYaHeures(12)).order("debut").limit(200);
  if (type && TYPES_SESSION[type]) requete = requete.eq("type", type);
  const { data } = await requete;
  const maintenant = instant();
  const sessions = ((data ?? []) as unknown as SessionLive[]).filter((s) => s.statut === "en_direct" || new Date(s.debut).getTime() + s.duree_min * 60000 > maintenant);

  // Regroupement par jour (heure de Lomé)
  const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lome" });
  const jours = new Map<string, SessionLive[]>();
  for (const s of sessions) {
    const j = s.statut === "en_direct" ? "En direct maintenant" : jour(s.debut);
    jours.set(j, [...(jours.get(j) ?? []), s]);
  }

  return (
    <div className="lv-page">
      <header className="lv-entete">
        <h1><CalendarDays size={24} /> {type && TITRES[type] ? TITRES[type] : "Agenda des sessions"}</h1>
        <nav className="lv-filtres" aria-label="Type de session">
          <Link href="/visio/agenda" className={!type ? "is-active" : ""}>Tout</Link>
          {Object.entries(TITRES).map(([k, l]) => <Link key={k} href={`/visio/agenda?type=${k}`} className={type === k ? "is-active" : ""}>{l}</Link>)}
        </nav>
      </header>
      {sessions.length === 0 && <p className="lv-vide">Rien de programmé pour le moment dans cette rubrique.</p>}
      {[...jours.entries()].map(([j, liste]) => (
        <section key={j}>
          <h2 className="lv-titre lv-jour">{j === "En direct maintenant" ? <span className="lv-pastille" /> : null}{j}</h2>
          <div className="lv-grille">{liste.map((s) => <CarteLive key={s.id} s={s} />)}</div>
        </section>
      ))}
    </div>
  );
}
