import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, Clock, Radio, UserCheck, UserX, Video } from "lucide-react";
import { salleService } from "@/lib/livekit";
import { TYPES_SESSION } from "@/lib/roles";

type Statut = { statut: string; retard_min: number; depart: string | null; nom: string | null; prenom: string | null; arrivee: string | null };

/* =============================================
   VUE GLOBALE DU JOUR (DG, fondateurs, administration)
   Présences du personnel et des apprenants + classe virtuelle en direct
   ============================================= */
export default async function VueGlobale({ supabase, pointage, classes }: { supabase: SupabaseClient; pointage: boolean; classes: boolean }) {
  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const finJour = new Date(`${aujourdhui}T23:59:59Z`).toISOString();
  const [perso, appr, sessions, salles] = await Promise.all([
    pointage ? supabase.rpc("statuts_pointage", { p_debut: aujourdhui, p_fin: aujourdhui, p_categorie: "personnel" }) : null,
    pointage ? supabase.rpc("statuts_pointage", { p_debut: aujourdhui, p_fin: aujourdhui, p_categorie: "apprenant" }) : null,
    classes ? supabase.from("sessions_live").select("id, titre, type, statut, debut, salle").gte("debut", `${aujourdhui}T00:00:00Z`).lte("debut", finJour).neq("statut", "annulee").order("debut") : null,
    classes ? salleService()?.listRooms().catch(() => []) ?? Promise.resolve([]) : Promise.resolve([]),
  ]);

  const bilan = (l: Statut[]) => ({
    total: l.filter((x) => x.statut !== "repos").length,
    presents: l.filter((x) => ["present", "retard"].includes(x.statut)).length,
    retards: l.filter((x) => x.statut === "retard"),
    absents: l.filter((x) => x.statut === "absent").length,
    permissions: l.filter((x) => x.statut === "permission").length,
  });
  const p = bilan((perso?.data ?? []) as Statut[]);
  const a = bilan((appr?.data ?? []) as Statut[]);
  const ouvertes = new Map((salles ?? []).map((r) => [r.name, r.numParticipants]));
  const liste = (sessions?.data ?? []) as { id: string; titre: string; type: string; statut: string; debut: string; salle: string }[];
  const derniersRetards = [...p.retards, ...a.retards].sort((x, y) => (y.arrivee ?? "").localeCompare(x.arrivee ?? "")).slice(0, 6);

  return (
    <section className="g-card g-global">
      <div className="g-card-head"><h2>Vue globale du jour</h2><span className="g-detail">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lome" })}</span></div>
      <div className="g-global-grid">
        {pointage && (
          <>
            <Link href="/gestion/pointage?cat=personnel" className="g-global-box">
              <span><UserCheck size={16} /> Personnel</span>
              <strong>{p.presents}<small>/{p.total}</small></strong>
              <em>{p.retards.length} retard(s) · {p.absents} absent(s) · {p.permissions} permission(s)</em>
              <i className="g-bar"><b style={{ width: `${p.total ? (p.presents / p.total) * 100 : 0}%` }} /></i>
            </Link>
            <Link href="/gestion/pointage?cat=apprenant" className="g-global-box">
              <span><UserCheck size={16} /> Apprenants</span>
              <strong>{a.presents}<small>/{a.total}</small></strong>
              <em>{a.retards.length} retard(s) · {a.absents} absent(s) · {a.permissions} permission(s)</em>
              <i className="g-bar"><b style={{ width: `${a.total ? (a.presents / a.total) * 100 : 0}%` }} /></i>
            </Link>
          </>
        )}
        {classes && (
          <Link href="/gestion/classes" className="g-global-box">
            <span><Radio size={16} /> Classe virtuelle</span>
            <strong>{liste.filter((s) => ouvertes.has(s.salle) || s.statut === "en_direct").length}<small> en direct</small></strong>
            <em>{[...ouvertes.values()].reduce((x, y) => x + y, 0)} personne(s) connectée(s) · {liste.length} session(s) aujourd&#39;hui</em>
          </Link>
        )}
      </div>

      <div className="g-grid-2">
        {pointage && (
          <div>
            <h3 className="g-subtitle"><Clock size={15} /> Derniers retards</h3>
            {derniersRetards.length === 0 ? <p className="g-empty">Aucun retard aujourd&#39;hui. <UserX size={13} /></p> : (
              <ul className="g-todo">
                {derniersRetards.map((r, i) => (
                  <li key={i}><span><span className="g-count is-hot">+{r.retard_min}</span> {r.prenom} {r.nom} — arrivé(e) à {r.arrivee ? new Date(r.arrivee).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : ""}</span></li>
                ))}
              </ul>
            )}
          </div>
        )}
        {classes && (
          <div>
            <h3 className="g-subtitle"><Video size={15} /> Sessions du jour</h3>
            {liste.length === 0 ? <p className="g-empty">Aucune session en ligne aujourd&#39;hui.</p> : (
              <ul className="g-todo">
                {liste.map((s) => (
                  <li key={s.id}>
                    <Link href={`/classe/${s.id}`}>
                      <span className={`g-count ${ouvertes.has(s.salle) ? "is-hot" : ""}`}>{ouvertes.get(s.salle) ?? new Date(s.debut).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" })}</span>
                      {s.titre} <small>· {TYPES_SESSION[s.type]}</small>
                      <ArrowRight size={15} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
