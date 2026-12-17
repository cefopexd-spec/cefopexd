import Link from "next/link";
import { redirect } from "next/navigation";
import { PlayCircle } from "lucide-react";
import HeureLocale from "@/components/HeureLocale";
import { getSession } from "@/lib/session";
import { TYPES_SESSION } from "@/lib/roles";

export const metadata = { title: "Enregistrements" };

/* =============================================
   CEFOPEXD LIVE — ENREGISTREMENTS (replays des sessions)
   ============================================= */
export default async function EnregistrementsPage() {
  const { supabase, user } = await getSession();
  if (!user) redirect("/connexion?next=/visio/enregistrements");
  const { data } = await supabase.from("session_enregistrements")
    .select("id, session_id, duree_s, debut, sessions_live(titre, type)")
    .eq("statut", "termine").order("debut", { ascending: false }).limit(100);
  const replays = (data ?? []) as unknown as { id: string; session_id: string; duree_s: number | null; debut: string; sessions_live: { titre: string; type: string } | null }[];

  return (
    <div className="lv-page">
      <header className="lv-entete"><h1><PlayCircle size={24} /> Enregistrements</h1></header>
      {replays.length === 0 ? (
        <p className="lv-vide">Aucun enregistrement disponible. L&#39;animateur peut enregistrer une session depuis la salle.</p>
      ) : (
        <ul className="lv-replays">
          {replays.map((r) => (
            <li key={r.id}>
              <Link href={`/classe/${r.session_id}#replays`}>
                <span className="lv-replay-ico"><PlayCircle size={26} /></span>
                <span>
                  <strong>{r.sessions_live?.titre ?? "Session"}</strong>
                  <small>{TYPES_SESSION[r.sessions_live?.type ?? ""] ?? "Session"} · <HeureLocale iso={r.debut} format="jour" />{r.duree_s ? ` · ${Math.round(r.duree_s / 60)} min` : ""}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
