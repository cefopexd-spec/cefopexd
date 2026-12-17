import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Award, BookOpen, CalendarPlus, CheckCircle2, ClipboardList, Download, Eye, GraduationCap, HelpCircle, KeyRound,
  LogIn, MessageSquare, PlayCircle, Plus, Radio, Sparkles, UserPlus, Users, Video,
} from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale from "@/components/HeureLocale";
import { LogoCefoCampus } from "@/components/marques/Logos";
import { getSession, requireProfil, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";
import { livekitConfig } from "@/lib/livekit";
import { SELECT_COURS, dateLimiteDepassee, type Cours, type Devoir } from "@/lib/campus";
import { estApprenantPointage } from "@/app/pointage/carte";
import BarreClasse from "./BarreClasse";
import { CarteCours, CarteSession, SELECT_SESSION, type SessionResume } from "./Cartes";
import { ilYaHeures, instant } from "@/app/visio/CarteLive";
import { activerCle } from "./actions";

export const metadata = { title: "Cours en ligne" };

type Props = { searchParams: Promise<{ espace?: string; filiere?: string }> };
type Espace = "professeur" | "etudiant" | "decouvrir";
const ENSEIGNANTS = ["professeur", "dg", "admin", "pedagogique"];
const ESPACES: Record<Espace, string> = { professeur: "Espace professeur", etudiant: "Espace étudiant", decouvrir: "Découvrir le Campus" };

/* =============================================
   CEFOPEXD CAMPUS — un espace par profil :
   · visiteur non connecté : présentation et choix de l'entrée (étudiant, professeur, futur étudiant) ;
   · étudiant : ses cours, ses travaux à rendre, ses notes, ses directs (aucune création) ;
   · professeur : ses cours, création, travaux à corriger, questions, directs (et aperçu « comme un étudiant ») ;
   · autre compte : découverte, clé d'accès, pré-inscription.
   ============================================= */
export default async function ClassePage({ searchParams }: Props) {
  const p = await searchParams;
  const session = await getSession();
  if (!session.user) return <AccueilPublic />;
  const { supabase, user, profil } = await requireProfil("/classe");
  const role = roleActif(profil);
  const enseigne = !!role && ENSEIGNANTS.includes(role);

  const [{ count: cles }, apprenant] = await Promise.all([
    supabase.from("cles_utilisations").select("cle_id", { count: "exact", head: true }).eq("profil_id", user.id),
    enseigne ? Promise.resolve(false) : estApprenantPointage(supabase, user.id, role),
  ]);
  const espaces: Espace[] = enseigne ? ["professeur", "etudiant"] : apprenant || (cles ?? 0) > 0 ? ["etudiant"] : ["decouvrir"];
  const espace: Espace = espaces.includes(p.espace as Espace) ? (p.espace as Espace) : espaces[0];
  const personnel = !!role && ROLES_PERSONNEL.includes(role);
  const prenom = profil.prenom || profil.pseudo || "";

  return (
    <>
      <BarreClasse retour={personnel ? "/gestion" : "/mon-espace"} titre={`CeFoPExD Campus · ${ESPACES[espace]}`}>
        <Link href="/visio"><Video size={16} /> CeFoPExD Visio</Link>
        {espace === "professeur" && <Link href="/classe/cours/nouveau"><Plus size={16} /> Créer un cours</Link>}
        {espace === "professeur" && <Link href="/classe/programmer?type=cours" className="btn-hero-red btn-sm"><CalendarPlus size={16} /> Programmer un direct</Link>}
      </BarreClasse>
      <main className="cv-main">
        {espaces.length > 1 && (
          <nav className="cp-espaces" aria-label="Choisir l'espace">
            {espaces.map((e) => (
              <Link key={e} href={`/classe?espace=${e}`} className={espace === e ? "is-active" : ""} aria-current={espace === e ? "page" : undefined}>
                {e === "professeur" ? <GraduationCap size={17} /> : <Eye size={17} />}
                {e === "etudiant" && enseigne ? "Voir comme un étudiant" : ESPACES[e]}
              </Link>
            ))}
          </nav>
        )}
        {!livekitConfig() && <div className="form-error" role="alert">CeFoPExD Visio n&#39;est pas encore activé sur le serveur : les cours en direct ouvriront très bientôt.</div>}
        {espace === "professeur" && <VueProfesseur supabase={supabase} moi={user.id} prenom={prenom} gestion={!!role && ["dg", "admin", "pedagogique"].includes(role)} />}
        {espace === "etudiant" && <VueEtudiant supabase={supabase} moi={user.id} prenom={prenom} apercu={enseigne} filtre={p.filiere ?? ""} />}
        {espace === "decouvrir" && <VueDecouvrir supabase={supabase} prenom={prenom} personnel={personnel} />}
      </main>
    </>
  );
}

/* ---------- PAGE PUBLIQUE (non connecté) ---------- */
async function AccueilPublic() {
  const { supabase } = await getSession();
  const { data: filieres } = await supabase.from("filieres").select("slug, nom, duree").eq("active", true).order("nom");
  const suivant = encodeURIComponent("/classe");
  return (
    <>
      <BarreClasse retour="/" titre="CeFoPExD Campus">
        <Link href={`/connexion?next=${suivant}`}><LogIn size={16} /> Se connecter</Link>
      </BarreClasse>
      <main className="cv-main">
        <section className="cp-public-hero">
          <LogoCefoCampus taille={64} />
          <div>
            <span className="cv-hero-kicker">CeFoPExD Campus</span>
            <h1>L&#39;université en ligne du CeFoPExD</h1>
            <p>Les cours de chaque filière, accessibles partout dans le monde : vidéos et documents des professeurs, devoirs et exposés, quiz, questions au professeur et cours en direct.</p>
          </div>
        </section>

        <section>
          <h2 className="cv-title"><LogIn size={18} /> Entrer sur le Campus</h2>
          <div className="cp-entrees">
            <Link href={`/connexion?next=${suivant}`} className="cp-entree is-etudiant">
              <span className="cp-entree-ico"><BookOpen size={26} /></span>
              <strong>Je suis étudiant</strong>
              <span>Mes cours, mes devoirs à rendre, mes notes, mes quiz et mes cours en direct.</span>
              <em>Se connecter →</em>
            </Link>
            <Link href={`/connexion?next=${encodeURIComponent("/classe?espace=professeur")}`} className="cp-entree is-professeur">
              <span className="cp-entree-ico"><GraduationCap size={26} /></span>
              <strong>Je suis professeur</strong>
              <span>Créer mes cours, déposer mes supports, corriger les travaux, programmer mes directs.</span>
              <em>Espace professeur →</em>
            </Link>
            <Link href="/inscription" className="cp-entree is-futur">
              <span className="cp-entree-ico"><UserPlus size={26} /></span>
              <strong>Je suis futur étudiant</strong>
              <span>Découvrez nos filières et faites votre pré-inscription : votre accès au Campus s&#39;ouvre ensuite.</span>
              <em>Me pré-inscrire →</em>
            </Link>
          </div>
        </section>

        <section className="cp-atouts">
          {[
            { Ico: PlayCircle, t: "Cours vidéo et documents", d: "Regardez les cours en plein écran et téléchargez les supports." },
            { Ico: ClipboardList, t: "Devoirs et exposés", d: "Rendez vos travaux en ligne, recevez note et appréciation." },
            { Ico: HelpCircle, t: "Quiz corrigés", d: "Testez-vous : la correction s'affiche dès la validation." },
            { Ico: MessageSquare, t: "Questions au professeur", d: "Posez vos questions, toute la classe profite des réponses." },
            { Ico: Radio, t: "Cours en direct", d: "Suivez les cours en visio, même quand le professeur est à l'étranger." },
            { Ico: Download, t: "Partout, tout le temps", d: "Sur ordinateur, tablette et téléphone, à votre rythme." },
          ].map(({ Ico, t, d }) => (
            <div key={t} className="cp-atout"><Ico size={22} /><strong>{t}</strong><span>{d}</span></div>
          ))}
        </section>

        {(filieres ?? []).length > 0 && (
          <section>
            <h2 className="cv-title"><Sparkles size={18} /> Les filières du Campus</h2>
            <div className="cp-filieres">
              {(filieres ?? []).map((f) => (
                <Link key={f.slug} href={`/filieres/${f.slug}`} className="cp-filiere"><GraduationCap size={18} /><span><strong>{f.nom}</strong>{f.duree && <small>{f.duree}</small>}</span></Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}

/* ---------- ESPACE PROFESSEUR ---------- */
type RenduACorriger = { id: string; auteur_nom: string | null; updated_at: string; cours_devoirs: { titre: string; cours_id: string; cours: { titre: string } } };
type QuestionOuverte = { id: string; contenu: string; auteur_nom: string | null; created_at: string; cours_id: string; cours: { titre: string } };

async function VueProfesseur({ supabase, moi, prenom, gestion }: { supabase: SupabaseClient; moi: string; prenom: string; gestion: boolean }) {
  const [{ data: c }, { data: rendus }, { data: questions }, { data: sess }] = await Promise.all([
    supabase.from("cours").select(SELECT_COURS).order("updated_at", { ascending: false }).limit(300),
    supabase.from("cours_rendus").select("id, auteur_nom, updated_at, cours_devoirs!inner(titre, cours_id, cours!inner(titre, professeur_id))")
      .is("corrige_le", null).eq("cours_devoirs.cours.professeur_id", moi).order("updated_at").limit(50),
    supabase.from("cours_questions").select("id, contenu, auteur_nom, created_at, cours_id, cours!inner(titre, professeur_id)")
      .is("parent_id", null).eq("resolue", false).eq("cours.professeur_id", moi).neq("auteur_id", moi).order("created_at").limit(50),
    supabase.from("sessions_live").select(SELECT_SESSION).eq("type", "cours").eq("animateur_id", moi).in("statut", ["programmee", "en_direct"])
      .gte("debut", ilYaHeures(24)).order("debut").limit(20),
  ]);
  const tous = (c ?? []) as unknown as Cours[];
  const miens = tous.filter((x) => x.professeur_id === moi);
  const autres = tous.filter((x) => x.professeur_id !== moi);
  const R = (rendus ?? []) as unknown as RenduACorriger[];
  const Q = (questions ?? []) as unknown as QuestionOuverte[];
  const S = ((sess ?? []) as unknown as SessionResume[]).filter((s) => new Date(s.debut).getTime() + s.duree_min * 60000 > instant());

  return (
    <>
      <section className="cv-hero cp-hero-prof">
        <div>
          <span className="cv-hero-kicker">Espace professeur</span>
          <h1>Bonjour{prenom ? ` ${prenom}` : ""}, voici vos cours</h1>
          <p>Créez et animez vos cours depuis n&#39;importe où : vos étudiants retrouvent tout dans leur espace.</p>
        </div>
        <div className="cv-hero-stats">
          <div><strong>{miens.length}</strong><span>cours</span></div>
          <div><strong>{R.length}</strong><span>travaux à corriger</span></div>
          <div><strong>{Q.length}</strong><span>questions en attente</span></div>
          <div><strong>{S.length}</strong><span>directs à venir</span></div>
        </div>
      </section>

      <section className="cp-actions-rapides">
        <Link href="/classe/cours/nouveau" className="cp-action"><Plus size={20} /><strong>Créer un cours</strong><span>Intitulé, filière, objectifs</span></Link>
        <Link href="/classe/programmer?type=cours" className="cp-action"><CalendarPlus size={20} /><strong>Programmer un direct</strong><span>Cours en visio, même à distance</span></Link>
        <Link href="/classe?espace=etudiant" className="cp-action"><Eye size={20} /><strong>Voir comme un étudiant</strong><span>Vérifier ce que voit la classe</span></Link>
      </section>

      <section>
        <h2 className="cv-title"><GraduationCap size={18} /> Mes cours</h2>
        {miens.length === 0 ? (
          <div className="cp-astuce">
            <BookOpen size={18} />
            <p>Vous n&#39;avez pas encore de cours. Créez-le, déposez vos vidéos et supports, puis publiez-le : les étudiants de la filière y auront accès.</p>
            <Link href="/classe/cours/nouveau" className="btn-hero-primary btn-sm"><Plus size={15} /> Créer un cours</Link>
          </div>
        ) : <div className="cp-cours-grille">{miens.map((x) => <CarteCours key={x.id} c={x} />)}</div>}
      </section>

      <div className="cv-grid">
        <section className="g-card">
          <div className="g-card-head"><h2><ClipboardList size={18} /> Travaux à corriger</h2></div>
          {R.length === 0 ? <p className="g-empty">Aucun travail en attente de correction.</p> : (
            <ul className="cp-a-rendre is-liste">
              {R.map((r) => (
                <li key={r.id}><Link href={`/classe/cours/${r.cours_devoirs.cours_id}?onglet=devoirs`}>
                  <strong>{r.auteur_nom ?? "Étudiant"} · {r.cours_devoirs.titre}</strong>
                  <small>{r.cours_devoirs.cours.titre} · rendu le <HeureLocale iso={r.updated_at} /></small>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <section className="g-card">
          <div className="g-card-head"><h2><MessageSquare size={18} /> Questions des étudiants</h2></div>
          {Q.length === 0 ? <p className="g-empty">Aucune question en attente de réponse.</p> : (
            <ul className="cp-a-rendre is-liste">
              {Q.map((q) => (
                <li key={q.id}><Link href={`/classe/cours/${q.cours_id}?onglet=questions`}>
                  <strong>{q.auteur_nom ?? "Étudiant"} : {q.contenu.slice(0, 90)}{q.contenu.length > 90 ? "…" : ""}</strong>
                  <small>{q.cours.titre} · <HeureLocale iso={q.created_at} /></small>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <h2 className="cv-title"><Radio size={18} /> Mes prochains cours en direct</h2>
        {S.length === 0 ? <p className="g-empty">Aucun direct programmé. Ouvrez un cours puis « Programmer un direct ».</p> : <div className="cv-cards">{S.map((s) => <CarteSession key={s.id} s={s} />)}</div>}
      </section>

      {gestion && autres.length > 0 && (
        <section>
          <h2 className="cv-title"><Users size={18} /> Supervision : tous les cours des professeurs ({autres.length})</h2>
          <div className="cp-cours-grille">{autres.map((x) => <CarteCours key={x.id} c={x} />)}</div>
        </section>
      )}
    </>
  );
}

/* ---------- ESPACE ÉTUDIANT ---------- */
type DevoirAvecCours = Devoir & { cours: { titre: string; couleur: string; publie: boolean } | null };
type Note = { id: string; note: number | null; corrige_le: string; cours_devoirs: { titre: string; bareme: number; cours_id: string; cours: { titre: string } } };

async function VueEtudiant({ supabase, moi, prenom, apercu, filtre }: { supabase: SupabaseClient; moi: string; prenom: string; apercu: boolean; filtre: string }) {
  const [{ data: c }, { data: d }, { data: mesRendus }, { data: notes }, { data: sess }, { data: replays }, { data: dossier }] = await Promise.all([
    supabase.from("cours").select(SELECT_COURS).eq("publie", true).order("updated_at", { ascending: false }).limit(300),
    supabase.from("cours_devoirs").select("*, cours(titre, couleur, publie)").order("date_limite", { ascending: true, nullsFirst: false }).limit(200),
    supabase.from("cours_rendus").select("devoir_id").eq("auteur_id", moi),
    supabase.from("cours_rendus").select("id, note, corrige_le, cours_devoirs!inner(titre, bareme, cours_id, cours(titre))").eq("auteur_id", moi).not("corrige_le", "is", null).order("corrige_le", { ascending: false }).limit(8),
    supabase.from("sessions_live").select(SELECT_SESSION).eq("type", "cours").neq("statut", "annulee").gte("debut", ilYaHeures(30 * 24)).order("debut").limit(300),
    supabase.from("session_enregistrements").select("session_id").eq("statut", "termine"),
    supabase.from("apprenants").select("filieres(nom)").eq("profil_id", moi).limit(1).maybeSingle(),
  ]);
  const tous = (c ?? []) as unknown as Cours[];
  const filieresDispo = [...new Map(tous.filter((x) => x.filiere_id).map((x) => [x.filiere_id!, x.filieres?.nom ?? ""])).entries()];
  const cours = tous.filter((x) => !filtre || x.filiere_id === filtre || (filtre === "commun" && !x.filiere_id));
  const rendus = new Set((mesRendus ?? []).map((r) => r.devoir_id));
  const aRendre = ((d ?? []) as unknown as DevoirAvecCours[]).filter((x) => x.cours?.publie && !rendus.has(x.id) && !dateLimiteDepassee(x));
  const N = (notes ?? []) as unknown as Note[];
  const sessions = (sess ?? []) as unknown as SessionResume[];
  const avecReplay = new Set((replays ?? []).map((r) => r.session_id));
  const t = instant();
  const fin = (s: SessionResume) => new Date(s.debut).getTime() + s.duree_min * 60000;
  const direct = sessions.filter((s) => s.statut === "en_direct");
  const aVenir = sessions.filter((s) => s.statut === "programmee" && fin(s) > t);
  const passees = sessions.filter((s) => s.statut === "terminee" || (s.statut === "programmee" && fin(s) <= t)).reverse();
  const filiere = (dossier?.filieres as unknown as { nom: string } | null)?.nom;

  return (
    <>
      {apercu && <div className="cp-apercu"><Eye size={17} /> Aperçu : voici le Campus tel que le voient les étudiants (sans les outils de création).</div>}
      <section className="cv-hero">
        <div>
          <span className="cv-hero-kicker">Espace étudiant{filiere ? ` · ${filiere}` : ""}</span>
          <h1>{apercu ? "Le Campus des étudiants" : `Bonjour${prenom ? ` ${prenom}` : ""}, bon travail !`}</h1>
          <p>Vos cours, vos travaux à rendre, vos quiz et vos cours en direct, au même endroit.</p>
        </div>
        <div className="cv-hero-stats">
          <div><strong>{tous.length}</strong><span>cours</span></div>
          <div><strong>{aRendre.length}</strong><span>à rendre</span></div>
          <div><strong>{direct.length}</strong><span>en direct</span></div>
          <div><strong>{aVenir.length}</strong><span>directs à venir</span></div>
        </div>
      </section>

      {direct.length > 0 && (
        <section>
          <h2 className="cv-title"><Radio size={18} /> En direct maintenant</h2>
          <div className="cv-cards">{direct.map((s) => <CarteSession key={s.id} s={s} />)}</div>
        </section>
      )}

      {aRendre.length > 0 && (
        <section className="g-card">
          <div className="g-card-head"><h2><ClipboardList size={18} /> À rendre prochainement</h2></div>
          <ul className="cp-a-rendre">
            {aRendre.slice(0, 8).map((x) => (
              <li key={x.id} style={{ ["--cp" as string]: x.cours?.couleur ?? "#0B22D6" }}>
                <Link href={`/classe/cours/${x.cours_id}?onglet=devoirs`}>
                  <strong>{x.titre}</strong>
                  <small>{x.cours?.titre}{x.date_limite ? <> · avant le <HeureLocale iso={x.date_limite} /></> : ""}</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="cv-title"><BookOpen size={18} /> Mes cours</h2>
        {filieresDispo.length > 1 && (
          <nav className="g-tabs cp-filtres" aria-label="Filtrer par filière">
            <Link href="/classe?espace=etudiant" className={!filtre ? "is-active" : ""}>Tous</Link>
            {filieresDispo.map(([id, nom]) => <Link key={id} href={`/classe?espace=etudiant&filiere=${id}`} className={filtre === id ? "is-active" : ""}>{nom}</Link>)}
            {tous.some((x) => !x.filiere_id) && <Link href="/classe?espace=etudiant&filiere=commun" className={filtre === "commun" ? "is-active" : ""}>Cours communs</Link>}
          </nav>
        )}
        {cours.length === 0
          ? <p className="g-empty">Aucun cours n&#39;est encore publié pour votre filière. Revenez bientôt, ou activez une clé d&#39;accès ci-dessous.</p>
          : <div className="cp-cours-grille">{cours.map((x) => <CarteCours key={x.id} c={x} />)}</div>}
      </section>

      {N.length > 0 && (
        <section className="g-card">
          <div className="g-card-head"><h2><Award size={18} /> Mes dernières notes</h2></div>
          <ul className="cp-scores">
            {N.map((n) => (
              <li key={n.id}>
                <span><Link href={`/classe/cours/${n.cours_devoirs.cours_id}?onglet=devoirs`}>{n.cours_devoirs.titre}</Link> <small>· {n.cours_devoirs.cours?.titre}</small></span>
                <strong>{n.note !== null ? `${n.note} / ${n.cours_devoirs.bareme}` : <CheckCircle2 size={16} />}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="cv-title"><Video size={18} /> Prochains cours en direct</h2>
        {aVenir.length === 0 ? <p className="g-empty">Aucun cours en direct programmé pour le moment.</p> : <div className="cv-cards">{aVenir.map((s) => <CarteSession key={s.id} s={s} />)}</div>}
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
          <div className="g-card-head"><h2><PlayCircle size={18} /> Replays des cours en direct (30 jours)</h2></div>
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
    </>
  );
}

/* ---------- DÉCOUVRIR (compte sans accès étudiant ni professeur) ---------- */
async function VueDecouvrir({ supabase, prenom, personnel }: { supabase: SupabaseClient; prenom: string; personnel: boolean }) {
  const { data: c } = await supabase.from("cours").select(SELECT_COURS).eq("publie", true).order("updated_at", { ascending: false }).limit(60);
  const cours = (c ?? []) as unknown as Cours[];
  return (
    <>
      <section className="cv-hero">
        <div>
          <span className="cv-hero-kicker">Découvrir le Campus</span>
          <h1>Bienvenue{prenom ? ` ${prenom}` : ""} sur CeFoPExD Campus</h1>
          <p>{personnel
            ? "Vous consultez les cours publiés par les professeurs du centre."
            : "Les cours en ligne sont réservés aux étudiants du centre. Faites votre pré-inscription ou activez la clé d'accès remise par le centre pour rejoindre votre filière."}</p>
        </div>
      </section>
      {!personnel && (
        <div className="cp-entrees">
          <Link href="/inscription" className="cp-entree is-futur">
            <span className="cp-entree-ico"><UserPlus size={26} /></span>
            <strong>Me pré-inscrire</strong>
            <span>Choisissez votre filière : dès votre pré-inscription, votre espace étudiant s&#39;ouvre.</span>
            <em>Commencer →</em>
          </Link>
          <div className="cp-entree is-etudiant">
            <span className="cp-entree-ico"><KeyRound size={26} /></span>
            <strong>J&#39;ai une clé d&#39;accès</strong>
            <ActionForm action={activerCle} submitLabel="Activer ma clé" className="g-form" submitClassName="btn-hero-primary btn-sm">
              <input name="code" className="g-input cv-key" placeholder="CEF-XXXX-XXXX" required autoComplete="off" />
            </ActionForm>
          </div>
        </div>
      )}
      <section>
        <h2 className="cv-title"><BookOpen size={18} /> {personnel ? "Cours publiés" : "Cours ouverts à tous"}</h2>
        {cours.length === 0 ? <p className="g-empty">Aucun cours ouvert pour le moment.</p> : <div className="cp-cours-grille">{cours.map((x) => <CarteCours key={x.id} c={x} />)}</div>}
      </section>
    </>
  );
}
