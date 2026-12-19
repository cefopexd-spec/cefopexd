import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { compteursGestion, liensGestion, rubriqueDuLien } from "@/lib/badges-gestion";
import { marquerToutLu } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

type Props = { searchParams: Promise<{ vue?: string; rubrique?: string }> };
type Notif = { id: string; titre: string; message: string | null; lien: string | null; lu: boolean; created_at: string };

/* =============================================
   TOUTES MES NOTIFICATIONS (gestion)
   Un clic ouvre la page concernée et la marque comme lue.
   ============================================= */
export default async function NotificationsPage({ searchParams }: Props) {
  const { vue, rubrique } = await searchParams;
  const { supabase, user, role, autorisees } = await requireGestion("tableau");
  const liens = liensGestion(autorisees);
  const nonLuesSeules = vue !== "toutes";

  let q = supabase.from("notifications").select("id, titre, message, lien, lu, created_at").eq("destinataire_id", user!.id)
    .order("created_at", { ascending: false }).limit(300);
  if (nonLuesSeules) q = q.eq("lu", false);
  const [{ data }, { badges, totalNonLues }] = await Promise.all([q, compteursGestion(supabase, user!.id, role, liens)]);

  const avecRubrique = ((data ?? []) as Notif[]).map((n) => ({ ...n, rubrique: rubriqueDuLien(n.lien, liens) }));
  const liste = rubrique ? avecRubrique.filter((n) => (n.rubrique ?? "autres") === rubrique) : avecRubrique;
  const parRubrique = new Map<string, number>();
  for (const n of avecRubrique) parRubrique.set(n.rubrique ?? "autres", (parRubrique.get(n.rubrique ?? "autres") ?? 0) + 1);
  const label = (k: string) => liens.find((l) => l.key === k)?.label ?? "Autres";
  const url = (p: { vue?: string; rubrique?: string }) => {
    const s = new URLSearchParams();
    if (p.vue) s.set("vue", p.vue);
    if (p.rubrique) s.set("rubrique", p.rubrique);
    const t = s.toString();
    return `/gestion/notifications${t ? `?${t}` : ""}`;
  };
  const aTraiter = liens.filter((l) => badges[l.key]?.aTraiter);

  return (
    <>
      <div className="g-page-head">
        <h1>Notifications</h1>
        <p>Cliquez sur une notification pour aller directement à la page où valider ou traiter la demande. Les chiffres rouges du menu indiquent les rubriques qui attendent une action.</p>
      </div>

      {aTraiter.length > 0 && (
        <div className="g-card">
          <div className="g-card-head"><h2>À traiter maintenant</h2></div>
          <div className="g-a-traiter">
            {aTraiter.map((l) => (
              <Link key={l.key} href={l.href}>
                <strong>{badges[l.key].aTraiter}</strong> {l.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="g-card">
        <div className="g-card-head">
          <h2><Bell size={18} /> {nonLuesSeules ? "Non lues" : "Toutes"} {totalNonLues > 0 && <span className="g-badge">{totalNonLues}</span>}</h2>
          {totalNonLues > 0 && (
            <form action={marquerToutLu}>
              <button type="submit" className="g-link-btn"><CheckCheck size={15} /> Tout marquer comme lu</button>
            </form>
          )}
        </div>
        <div className="g-filtres-notifs">
          <Link href={url({ rubrique })} className={nonLuesSeules ? "is-active" : ""}>Non lues</Link>
          <Link href={url({ vue: "toutes", rubrique })} className={nonLuesSeules ? "" : "is-active"}>Toutes</Link>
          <span aria-hidden>·</span>
          <Link href={url({ vue })} className={rubrique ? "" : "is-active"}>Toutes les rubriques</Link>
          {[...parRubrique.entries()].map(([k, n]) => (
            <Link key={k} href={url({ vue, rubrique: k })} className={rubrique === k ? "is-active" : ""}>{label(k)} ({n})</Link>
          ))}
        </div>
        {liste.length === 0 ? (
          <p className="g-empty">{nonLuesSeules ? "Aucune notification non lue." : "Aucune notification."}</p>
        ) : (
          <ul className="g-notifs">
            {liste.map((n) => (
              <li key={n.id} className={n.lu ? "" : "is-new"}>
                <a href={`/notifications/ouvrir/${n.id}?retour=gestion`} className="g-notif-lien">
                  <div>
                    <strong>{n.titre}</strong>
                    {n.message && <span>{n.message}</span>}
                    <small>{label(n.rubrique ?? "autres")} · {new Date(n.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lome" })}</small>
                  </div>
                  <em>{n.lien ? "Ouvrir →" : "Marquer lu"}</em>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
