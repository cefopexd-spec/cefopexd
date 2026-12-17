import Link from "next/link";
import { BookOpen, CalendarPlus, ClipboardList, GraduationCap, KeyRound, PlayCircle, Plus, Radio, Users, Video } from "lucide-react";
import { SELECT_COURS, dateLimiteDepassee, type Cours, type Devoir } from "@/lib/campus";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale from "@/components/HeureLocale";
import { requireProfil, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL, STATUTS_SESSION, TYPES_SESSION } from "@/lib/roles";
import { livekitConfig } from "@/lib/livekit";
import BarreClasse from "./BarreClasse";
import { ilYaHeures, instant } from "@/app/visio/CarteLive";
import { activerCle } from "./actions";

export const metadata = { title: "Cours en ligne" };

type Props = { searchParams: Promise<{ filiere?: string }> };

export type SessionResume = {
  id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; acces: string;
  description: string | null; animateur_id: string; filieres: { nom: string } | null; matieres: { nom: string } | null;
  animateur_nom: string | null;
};
export const SELECT_SESSION = "id, titre, type, statut, debut, duree_min, acces, description, animateur_id, filieres(nom), matieres(nom), animateur_nom";

/* =============================================
   CEFOPEXD CAMPUS — l'université en ligne du centre :
   cours par filière, devoirs à rendre, cours en direct, replays, clé d'accès
   ============================================= */
export default async function ClassePage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, user, profil } = await requireProfil("/classe");
  const role = roleActif(profil);
  const personnel = !!role && ROLES_PERSONNEL.includes(role);
  const enseigne = !!role && ["professeur", "dg", "admin", "pedagogique"].includes(role);
  const depuis = ilYaHeures(30 * 24);

  const [{ data }, { data: replays }, { data: coursBruts }, { data: devoirsBruts }, { data: mesRendus }, { data: filieres }] = await Promise.all([
    supabase.from("sessions_live").select(SELECT_SESSION).eq("type", "cours").neq("statut", "annulee").gte("debut", depuis).order("debut", { ascending: true }).limit(300),
    supabase.from("session_enregistrements").select("session_id").eq("statut", "termine"),
    supabase.from("cours").select(SELECT_COURS).order("updated_at", { ascending: false }).limit(300),
    supabase.from("cours_devoirs").select("*, cours(titre, couleur, publie)").order("date_limite", { ascending: true, nullsFirst: false }).limit(200),
    supabase.from("cours_rendus").select("devoir_id, corrige_le, note").eq("auteur_id", user.id),
    supabase.from("filieres").select("id, nom").eq("active", true).order("nom"),
  ]);
  const sessions = (data ?? []) as unknown as SessionResume[];
  const avecReplay = new Set((replays ?? []).map((r) => r.session_id));
  const maintenant = instant();
  const direct = sessions.filter((s) => s.statut === "en_direct");
  const aVenir = sessions.filter((s) => s.statut === "programmee" && new Date(s.debut).getTime() + s.duree_min * 60000 > maintenant);
  const passees = sessions.filter((s) => s.statut === "terminee" || (s.statut === "programmee" && new Date(s.debut).getTime() + s.duree_min * 60000 <= maintenant)).reverse();

  const tous = (coursBruts ?? []) as unknown as Cours[];
  const miens = tous.filter((c) => c.professeur_id === user.id);
  const filtre = p.filiere ?? "";
  const catalogue = tous.filter((c) => c.publie && c.professeur_id !== user.id && (!filtre || c.filiere_id === filtre || (filtre === "commun" && !c.filiere_id)));
  const filieresAvecCours = (filieres ?? []).filter((f) => tous.some((c) => c.publie && c.filiere_id === f.id));
  const rendus = new Set((mesRendus ?? []).map((r) => r.devoir_id));
  const devoirs = ((devoirsBruts ?? []) as unknown as (Devoir & { cours: { titre: string; couleur: string; publie: boolean } | null })[])
    .filter((d) => d.cours?.publie && !miens.some((c) => c.id === d.cours_id));
  const aRendre = devoirs.filter((d) => !rendus.has(d.id) && !dateLimiteDepassee(d));

  return (
    <>
      <BarreClasse retour={personnel ? "/gestion" : "/mon-espace"}>
        <Link href="/visio"><Video size={16} /> CeFoPExD Visio</Link>
        {enseigne && <Link href="/classe/cours/nouveau"><Plus size={16} /> Créer un cours</Link>}
        {personnel && <Link href="/classe/programmer?type=cours" className="btn-hero-red btn-sm"><CalendarPlus size={16} /> Programmer un cours en direct</Link>}
      </BarreClasse>
      <main className="cv-main">
        {!livekitConfig() && (
          <div className="form-error" role="alert">CeFoPExD Visio n&#39;est pas encore activé sur le serveur : les cours en direct ouvriront très bientôt.</div>
        )}

        <section className="cv-hero">
          <div>
            <span className="cv-hero-kicker">CeFoPExD Campus</span>
            <h1>L&#39;université en ligne du CeFoPExD</h1>
            <p>Vos cours par filière : vidéos et documents des professeurs à consulter et télécharger, devoirs et exposés à rendre, quiz, questions au professeur et cours en direct, depuis n&#39;importe où dans le monde.</p>
          </div>
          <div className="cv-hero-stats">
            <div><strong>{enseigne ? miens.length : catalogue.length}</strong><span>{enseigne ? "cours que j'enseigne" : "cours ouverts"}</span></div>
            {!enseigne && <div><strong>{aRendre.length}</strong><span>travaux à rendre</span></div>}
            <div><strong>{direct.length}</strong><span>en direct</span></div>
            <div><strong>{aVenir.length}</strong><span>directs à venir</span></div>
          </div>
        </section>

        {direct.length > 0 && (
          <section>
            <h2 className="cv-title"><Radio size={18} /> Cours en direct maintenant</h2>
            <div className="cv-cards">{direct.map((s) => <CarteSession key={s.id} s={s} />)}</div>
          </section>
        )}

        {enseigne && (
          <section>
            <h2 className="cv-title"><GraduationCap size={18} /> Les cours que j&#39;enseigne</h2>
            {miens.length === 0 ? (
              <div className="cp-astuce">
                <BookOpen size={18} />
                <p>Créez votre premier cours : déposez vos vidéos et supports, donnez des devoirs et des quiz, répondez aux questions et programmez vos directs, même depuis l&#39;étranger.</p>
                <Link href="/classe/cours/nouveau" className="btn-hero-primary btn-sm"><Plus size={15} /> Créer un cours</Link>
              </div>
            ) : <div className="cp-cours-grille">{miens.map((c) => <CarteCours key={c.id} c={c} />)}</div>}
          </section>
        )}

        {aRendre.length > 0 && (
          <section className="g-card">
            <div className="g-card-head"><h2><ClipboardList size={18} /> À rendre prochainement</h2></div>
            <ul className="cp-a-rendre">
              {aRendre.slice(0, 8).map((d) => (
                <li key={d.id} style={{ ["--cp" as string]: d.cours?.couleur ?? "#0B22D6" }}>
                  <Link href={`/classe/cours/${d.cours_id}?onglet=devoirs`}>
                    <strong>{d.titre}</strong>
                    <small>{d.cours?.titre}{d.date_limite ? <> · avant le <HeureLocale iso={d.date_limite} /></> : ""}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 className="cv-title"><BookOpen size={18} /> {enseigne ? "Les autres cours du Campus" : "Mes cours"}</h2>
          {filieresAvecCours.length > 1 && (
            <nav className="g-tabs cp-filtres" aria-label="Filtrer par filière">
              <Link href="/classe" className={!filtre ? "is-active" : ""}>Toutes</Link>
              {filieresAvecCours.map((f) => <Link key={f.id} href={`/classe?filiere=${f.id}`} className={filtre === f.id ? "is-active" : ""}>{f.nom}</Link>)}
              {tous.some((c) => c.publie && !c.filiere_id) && <Link href="/classe?filiere=commun" className={filtre === "commun" ? "is-active" : ""}>Cours communs</Link>}
            </nav>
          )}
          {catalogue.length === 0
            ? <p className="g-empty">{enseigne ? "Aucun autre cours publié pour le moment." : "Aucun cours n'est encore publié pour votre filière. Si vous avez une clé d'accès, activez-la ci-dessous."}</p>
            : <div className="cp-cours-grille">{catalogue.map((c) => <CarteCours key={c.id} c={c} />)}</div>}
        </section>

        <section>
          <h2 className="cv-title"><Video size={18} /> Prochains cours en direct</h2>
          {aVenir.length === 0 ? <p className="g-empty">Aucun cours en direct programmé pour vous pour le moment.</p> : (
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
            <div className="g-card-head"><h2><PlayCircle size={18} /> Cours en direct passés (30 jours)</h2></div>
            {passees.length === 0 ? <p className="g-empty">Aucune séance passée.</p> : (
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

function CarteCours({ c }: { c: Cours }) {
  return (
    <Link href={`/classe/cours/${c.id}`} className="cp-carte" style={{ ["--cp" as string]: c.couleur }}>
      <span className="cp-carte-bande"><GraduationCap size={22} /></span>
      <span className="cp-carte-corps">
        <small>{c.filieres?.nom ?? "Toutes filières"}{c.matieres?.nom ? ` · ${c.matieres.nom}` : ""}</small>
        <strong>{c.titre}</strong>
        <span className="cv-card-meta"><Users size={13} /> {c.professeur_nom ?? "Professeur"}{c.niveau ? ` · ${c.niveau}` : ""}</span>
        {!c.publie && <span className="g-status is-muted">Brouillon</span>}
      </span>
    </Link>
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
