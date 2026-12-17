import Link from "next/link";
import { CalendarPlus, KeyRound, PlayCircle, Radio, Users, Video } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale from "@/components/HeureLocale";
import { requireProfil, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL, STATUTS_SESSION, TYPES_SESSION } from "@/lib/roles";
import { livekitConfig } from "@/lib/livekit";
import BarreClasse from "./BarreClasse";
import { ilYaHeures, instant } from "@/app/visio/CarteLive";
import { activerCle } from "./actions";

export const metadata = { title: "Cours en ligne" };

export type SessionResume = {
  id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; acces: string;
  description: string | null; animateur_id: string; filieres: { nom: string } | null; matieres: { nom: string } | null;
  animateur_nom: string | null;
};
export const SELECT_SESSION = "id, titre, type, statut, debut, duree_min, acces, description, animateur_id, filieres(nom), matieres(nom), animateur_nom";

/* =============================================
   CEFOPEXD CAMPUS : cours en direct, à venir, clés d'accès, replays
   ============================================= */
export default async function ClassePage() {
  const { supabase, user, profil } = await requireProfil("/classe");
  const role = roleActif(profil);
  const personnel = !!role && ROLES_PERSONNEL.includes(role);
  const depuis = ilYaHeures(30 * 24);

  const [{ data }, { data: replays }] = await Promise.all([
    supabase.from("sessions_live").select(SELECT_SESSION).neq("statut", "annulee").gte("debut", depuis).order("debut", { ascending: true }).limit(300),
    supabase.from("session_enregistrements").select("session_id").eq("statut", "termine"),
  ]);
  const sessions = (data ?? []) as unknown as SessionResume[];
  const avecReplay = new Set((replays ?? []).map((r) => r.session_id));
  const maintenant = instant();
  const direct = sessions.filter((s) => s.statut === "en_direct");
  const aVenir = sessions.filter((s) => s.statut === "programmee" && new Date(s.debut).getTime() + s.duree_min * 60000 > maintenant);
  const passees = sessions.filter((s) => s.statut === "terminee" || (s.statut === "programmee" && new Date(s.debut).getTime() + s.duree_min * 60000 <= maintenant)).reverse();
  const mesSessions = aVenir.filter((s) => s.animateur_id === user.id);

  return (
    <>
      <BarreClasse retour={personnel ? "/gestion" : "/mon-espace"}>
        <Link href="/visio"><Video size={16} /> CeFoPExD Live</Link>
        {personnel && <Link href="/classe/programmer?type=cours" className="btn-hero-red btn-sm"><CalendarPlus size={16} /> Programmer un cours</Link>}
      </BarreClasse>
      <main className="cv-main">
        {!livekitConfig() && (
          <div className="form-error" role="alert">CeFoPExD Live n&#39;est pas encore activé sur le serveur : la visioconférence ouvrira très bientôt.</div>
        )}

        <section className="cv-hero">
          <div>
            <span className="cv-hero-kicker">CeFoPExD Campus</span>
            <h1>Les cours en ligne du CeFoPExD</h1>
            <p>Suivez vos cours en direct sur CeFoPExD Live, retrouvez les supports et les replays, activez votre clé d&#39;accès aux formations en ligne, depuis n&#39;importe où dans le monde.</p>
          </div>
          <div className="cv-hero-stats">
            <div><strong>{direct.length}</strong><span>en direct</span></div>
            <div><strong>{aVenir.length}</strong><span>à venir</span></div>
            {personnel && <div><strong>{mesSessions.length}</strong><span>que j&#39;anime</span></div>}
          </div>
        </section>

        {direct.length > 0 && (
          <section>
            <h2 className="cv-title"><Radio size={18} /> En direct maintenant</h2>
            <div className="cv-cards">{direct.map((s) => <CarteSession key={s.id} s={s} />)}</div>
          </section>
        )}

        <section>
          <h2 className="cv-title"><Video size={18} /> À venir</h2>
          {aVenir.length === 0 ? <p className="g-empty">Aucune session programmée pour vous pour le moment.</p> : (
            <div className="cv-cards">{aVenir.map((s) => <CarteSession key={s.id} s={s} />)}</div>
          )}
        </section>

        <div className="cv-grid">
          <section className="g-card">
            <div className="g-card-head"><h2><KeyRound size={18} /> J&#39;ai une clé d&#39;accès</h2></div>
            <p className="g-empty">Une clé remise par le centre ouvre l&#39;accès aux cours en ligne d&#39;une formation.</p>
            <ActionForm action={activerCle} submitLabel="Activer ma clé" className="g-form" submitClassName="btn-hero-primary btn-sm">
              <input name="code" className="g-input cv-key" placeholder="CEF-XXXX-XXXX" required autoComplete="off" />
            </ActionForm>
          </section>
          <section className="g-card">
            <div className="g-card-head"><h2><PlayCircle size={18} /> Sessions passées (30 jours)</h2></div>
            {passees.length === 0 ? <p className="g-empty">Aucune session passée.</p> : (
              <ul className="g-todo">
                {passees.slice(0, 12).map((s) => (
                  <li key={s.id}>
                    <Link href={`/classe/${s.id}`}>
                      <span className="g-count">{avecReplay.has(s.id) ? "▶" : "·"}</span>
                      <span>{s.titre}<br /><small><HeureLocale iso={s.debut} /></small></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

export function CarteSession({ s }: { s: SessionResume }) {
  const statut = STATUTS_SESSION[s.statut];
  return (
    <Link href={`/classe/${s.id}`} className={`cv-card ${s.statut === "en_direct" ? "is-live" : ""}`}>
      <div className="cv-card-top">
        <span className={`g-status ${statut?.className}`}>{s.statut === "en_direct" ? "● En direct" : statut?.label}</span>
        <small>{TYPES_SESSION[s.type]}</small>
      </div>
      <strong>{s.titre}</strong>
      <span className="cv-card-when"><HeureLocale iso={s.debut} /> · {s.duree_min} min</span>
      <span className="cv-card-meta">
        {s.filieres?.nom && <>{s.filieres.nom}{s.matieres?.nom ? ` — ${s.matieres.nom}` : ""} · </>}
        <Users size={13} /> {s.animateur_nom || "Animateur"}
      </span>
    </Link>
  );
}
