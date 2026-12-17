import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BookOpen, CalendarPlus, CheckCircle2, ClipboardList, Download, ExternalLink, Eye, EyeOff, FileText, GraduationCap,
  HelpCircle, Link2, ListChecks, MessageSquare, Pencil, PlayCircle, Radio, Trash2, Users, Video,
} from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale from "@/components/HeureLocale";
import { requireProfil } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { lienFichierServeur } from "@/lib/lien-fichier";
import { tailleFichier } from "@/lib/envoi-fichier";
import {
  GENRES_DEVOIR, ONGLETS_COURS, SELECT_COURS, dateLimiteDepassee, estVideoDirecte, lienIntegre,
  type AccesCours, type Cours, type Devoir, type OngletCours, type QuestionForum, type Quiz, type Rendu, type Ressource, type Tentative,
} from "@/lib/campus";
import BarreClasse from "../../BarreClasse";
import { CarteSession, SELECT_SESSION, type SessionResume } from "../../Cartes";
import { instant } from "@/app/visio/CarteLive";
import {
  basculerPublication, basculerQuiz, gererQuestion, noterRendu, supprimerCours, supprimerDevoir, supprimerRessource,
} from "../actions";
import { AjouterContenu, EditeurQuiz, FormQuestion, LecteurCours, NouveauDevoir, PasserQuiz, RendreDevoir } from "./Outils";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; r?: string; devoir?: string; quiz?: string; modifier?: string; vue?: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const { data } = await (await createClient()).from("cours").select("titre").eq("id", id).maybeSingle();
  return { title: data?.titre ?? "Cours" };
}

const ICONES = { video: PlayCircle, document: FileText, lien: Link2, texte: BookOpen } as const;
const lien = (x: { cle: string | null; stockage: string | null; nom_fichier: string | null }, dl = false) =>
  x.cle ? lienFichierServeur(x.cle, x.stockage ?? "supabase", x.nom_fichier, dl) : null;

/* =============================================
   ESPACE D'UN COURS : contenus, directs, devoirs, quiz, questions (et suivi pour l'enseignant)
   ============================================= */
export default async function CoursPage({ params, searchParams }: Props) {
  const { id } = await params;
  const q = await searchParams;
  const { supabase, user } = await requireProfil(`/classe/cours/${id}`);
  const [{ data: brut }, { data: droitBrut }] = await Promise.all([
    supabase.from("cours").select(SELECT_COURS).eq("id", id).maybeSingle(),
    supabase.rpc("acces_cours", { p_cours: id }),
  ]);
  const cours = brut as unknown as Cours | null;
  const droit = droitBrut as AccesCours | null;
  if (!cours || !droit) notFound();
  // Le professeur peut voir son cours exactement comme ses étudiants (?vue=etudiant)
  const proprietaire = droit === "enseignant";
  const apercu = proprietaire && q.vue === "etudiant";
  const enseignant = proprietaire && !apercu;
  const etudiant = droit === "etudiant";

  const onglets: { cle: OngletCours; label: string }[] = [...ONGLETS_COURS, ...(enseignant ? [{ cle: "suivi" as const, label: "Suivi des étudiants" }] : [])];
  const onglet = (onglets.find((o) => o.cle === q.onglet)?.cle ?? "contenus") as OngletCours;
  // Préfixe des liens internes (garde l'aperçu étudiant d'un onglet à l'autre)
  const base = `/classe/cours/${id}${apercu ? "?vue=etudiant&" : "?"}`;

  const [ressources, devoirs, rendus, quizs, tentatives, questions, sessions] = await Promise.all([
    supabase.from("cours_ressources").select("*").eq("cours_id", id).order("chapitre", { nullsFirst: true }).order("ordre").order("created_at"),
    supabase.from("cours_devoirs").select("*").eq("cours_id", id).order("date_limite", { ascending: true, nullsFirst: false }),
    supabase.from("cours_rendus").select("*, cours_devoirs!inner(cours_id)").eq("cours_devoirs.cours_id", id).order("created_at"),
    supabase.from("cours_quiz").select("*").eq("cours_id", id).order("created_at"),
    supabase.from("cours_quiz_tentatives").select("id, quiz_id, auteur_id, auteur_nom, score, total, created_at, cours_quiz!inner(cours_id)").eq("cours_quiz.cours_id", id).order("created_at", { ascending: false }),
    supabase.from("cours_questions").select("*").eq("cours_id", id).order("created_at"),
    supabase.from("sessions_live").select(SELECT_SESSION).eq("cours_id", id).neq("statut", "annulee").order("debut", { ascending: false }).limit(100),
  ]);
  const R = (ressources.data ?? []) as Ressource[];
  const D = (devoirs.data ?? []) as Devoir[];
  const RD = (rendus.data ?? []) as unknown as Rendu[];
  const Q = (quizs.data ?? []) as Quiz[];
  const T = (tentatives.data ?? []) as unknown as Tentative[];
  const QF = (questions.data ?? []) as QuestionForum[];
  const S = (sessions.data ?? []) as unknown as SessionResume[];

  const maintenant = instant();
  const finDe = (s: SessionResume) => new Date(s.debut).getTime() + s.duree_min * 60000;
  const directs = S.filter((s) => s.statut === "en_direct");
  const aVenir = S.filter((s) => s.statut === "programmee" && finDe(s) > maintenant).reverse();
  const passes = S.filter((s) => s.statut === "terminee" || (s.statut === "programmee" && finDe(s) <= maintenant));
  const aRendre = etudiant ? D.filter((d) => !RD.some((r) => r.devoir_id === d.id && r.auteur_id === user.id) && !dateLimiteDepassee(d)).length : 0;
  const enAttente = enseignant ? RD.filter((r) => !r.corrige_le).length : 0;
  const sansReponse = QF.filter((x) => !x.parent_id && !x.resolue).length;
  const compteurs: Partial<Record<OngletCours, number>> = {
    contenus: R.length, directs: directs.length + aVenir.length, devoirs: enseignant ? enAttente : aRendre,
    quiz: Q.filter((x) => enseignant || x.publie).length, questions: sansReponse,
  };

  return (
    <>
      <BarreClasse retour="/classe" titre="CeFoPExD Campus">
        {proprietaire && <Link href={apercu ? `/classe/cours/${id}` : `/classe/cours/${id}?vue=etudiant`}><Eye size={15} /> {apercu ? "Revenir à l'espace professeur" : "Voir comme un étudiant"}</Link>}
        {enseignant && <Link href={`/classe/cours/nouveau?id=${id}`}><Pencil size={15} /> Modifier</Link>}
        {enseignant && <Link href={`/classe/programmer?type=cours&cours=${id}`} className="btn-hero-red btn-sm"><CalendarPlus size={15} /> Programmer un direct</Link>}
      </BarreClasse>
      <main className="cv-main">
        {apercu && <div className="cp-apercu"><Eye size={17} /> Aperçu étudiant : voici votre cours tel que le voient vos étudiants. <Link href={`/classe/cours/${id}`}>Revenir à l&#39;espace professeur</Link></div>}
        <section className="cp-entete" style={{ ["--cp" as string]: cours.couleur }}>
          <div className="cp-entete-texte">
            <span className="cp-kicker"><GraduationCap size={15} /> {cours.filieres?.nom ?? "Toutes filières"}{cours.matieres?.nom ? ` · ${cours.matieres.nom}` : ""}{cours.niveau ? ` · ${cours.niveau}` : ""}</span>
            <h1>{cours.titre}</h1>
            <p className="cp-prof"><Users size={15} /> {cours.professeur_nom ?? "Professeur du cours"}</p>
            {cours.description && <p className="cp-desc">{cours.description}</p>}
          </div>
          <div className="cp-entete-stats">
            <div><strong>{R.length}</strong><span>contenus</span></div>
            <div><strong>{D.length}</strong><span>devoirs</span></div>
            <div><strong>{Q.filter((x) => enseignant || x.publie).length}</strong><span>quiz</span></div>
            {directs.length > 0 && <Link href={`${base}onglet=directs`} className="cp-live"><Radio size={16} /> En direct</Link>}
          </div>
        </section>

        {enseignant && (
          <div className={`cp-statut ${cours.publie ? "is-on" : ""}`}>
            {cours.publie ? <Eye size={17} /> : <EyeOff size={17} />}
            <span>{cours.publie ? "Cours publié : visible des étudiants de la filière." : "Brouillon : seuls les enseignants voient ce cours."}</span>
            <ActionForm action={basculerPublication} submitLabel={cours.publie ? "Retirer la publication" : "Publier le cours"} className="cp-inline" submitClassName={cours.publie ? "btn-hero-ghost btn-sm" : "btn-hero-primary btn-sm"}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="publie" value={cours.publie ? "0" : "1"} />
            </ActionForm>
          </div>
        )}

        <nav className="cp-onglets" aria-label="Rubriques du cours">
          {onglets.map((o) => (
            <Link key={o.cle} href={`${base}onglet=${o.cle}`} className={onglet === o.cle ? "is-active" : ""} aria-current={onglet === o.cle ? "page" : undefined}>
              {o.label}{compteurs[o.cle] ? <b>{compteurs[o.cle]}</b> : null}
            </Link>
          ))}
        </nav>

        {onglet === "contenus" && <Contenus cours={cours} R={R} enseignant={enseignant} lecture={q.r} base={base} />}
        {onglet === "directs" && (
          <section className="cp-bloc">
            {enseignant && (
              <div className="cp-astuce">
                <Radio size={18} />
                <p>Programmez vos cours en direct depuis n&#39;importe quel pays : l&#39;heure s&#39;affiche dans le fuseau de chaque étudiant. Les enregistrements restent disponibles en replay.</p>
                <Link href={`/classe/programmer?type=cours&cours=${id}`} className="btn-hero-red btn-sm"><CalendarPlus size={15} /> Programmer un direct</Link>
              </div>
            )}
            {directs.length > 0 && <><h2 className="cv-title"><Radio size={18} /> En direct maintenant</h2><div className="cv-cards">{directs.map((s) => <CarteSession key={s.id} s={s} />)}</div></>}
            <h2 className="cv-title"><Video size={18} /> Prochains cours en direct</h2>
            {aVenir.length ? <div className="cv-cards">{aVenir.map((s) => <CarteSession key={s.id} s={s} />)}</div> : <p className="g-empty">Aucun cours en direct programmé pour le moment.</p>}
            {passes.length > 0 && <><h2 className="cv-title"><PlayCircle size={18} /> Séances passées et replays</h2><div className="cv-cards">{passes.slice(0, 24).map((s) => <CarteSession key={s.id} s={s} />)}</div></>}
          </section>
        )}
        {onglet === "devoirs" && <Devoirs cours={id} D={D} RD={RD} enseignant={enseignant} moi={user.id} detail={q.devoir} base={base} />}
        {onglet === "quiz" && <Quizs cours={id} Q={Q} T={T} enseignant={enseignant} moi={user.id} ouvert={q.quiz} modifier={q.modifier === "1"} base={base} />}
        {onglet === "questions" && <Questions cours={id} QF={QF} enseignant={enseignant} moi={user.id} />}
        {onglet === "suivi" && enseignant && <Suivi D={D} RD={RD} Q={Q} T={T} />}

        {enseignant && onglet === "contenus" && (
          <details className="g-card cp-danger">
            <summary><Trash2 size={15} /> Supprimer ce cours</summary>
            <p className="g-empty">Tous les contenus, devoirs, travaux rendus, quiz et questions du cours seront effacés.</p>
            <ActionForm action={supprimerCours} submitLabel="Supprimer définitivement" className="g-form" submitClassName="btn-hero-red btn-sm">
              <input type="hidden" name="id" value={id} />
              <input name="confirmation" className="g-input" placeholder="Écrivez SUPPRIMER" required />
            </ActionForm>
          </details>
        )}
      </main>
    </>
  );
}

/* ---------- CONTENUS ---------- */
function Contenus({ cours, R, enseignant, lecture, base }: { cours: Cours; R: Ressource[]; enseignant: boolean; lecture?: string; base: string }) {
  const chapitres = [...new Set(R.map((r) => r.chapitre ?? ""))];
  const enCours = R.find((r) => r.id === lecture) ?? null;
  const urlVideo = enCours ? lien(enCours) ?? (enCours.url && estVideoDirecte(enCours.url) ? enCours.url : null) : null;
  const integre = enCours?.url ? lienIntegre(enCours.url) : null;
  const ordre = R.filter((r) => r.type === "video");
  const i = enCours ? ordre.findIndex((r) => r.id === enCours.id) : -1;

  return (
    <section className="cp-bloc">
      {enCours && (urlVideo || integre) && (
        <article className="cp-lecture">
          <LecteurCours src={urlVideo ?? undefined} integre={integre ?? undefined} titre={enCours.titre} />
          <div className="cp-lecture-infos">
            <div>
              <small>{enCours.chapitre ?? "Contenus"}</small>
              <h2>{enCours.titre}</h2>
              {enCours.description && <p>{enCours.description}</p>}
            </div>
            <div className="cp-actions">
              {i > 0 && <Link href={`${base}r=${ordre[i - 1].id}`} className="btn-hero-ghost btn-sm">← Vidéo précédente</Link>}
              {i >= 0 && i < ordre.length - 1 && <Link href={`${base}r=${ordre[i + 1].id}`} className="btn-hero-primary btn-sm">Vidéo suivante →</Link>}
              {enCours.cle && <a href={lien(enCours, true)!} className="btn-hero-ghost btn-sm"><Download size={15} /> Télécharger</a>}
            </div>
          </div>
        </article>
      )}
      {enCours?.type === "texte" && (
        <article className="g-card cp-lecon">
          <small>{enCours.chapitre ?? "Leçon"}</small>
          <h2>{enCours.titre}</h2>
          <div className="cp-lecon-texte">{enCours.contenu}</div>
        </article>
      )}

      {cours.objectifs && !enCours && (
        <div className="g-card cp-objectifs">
          <h2 className="cv-title"><CheckCircle2 size={18} /> Objectifs du cours</h2>
          <ul>{cours.objectifs.split("\n").filter((l) => l.trim()).map((l, k) => <li key={k}>{l.replace(/^[-•*]\s*/, "")}</li>)}</ul>
        </div>
      )}

      {R.length === 0 ? (
        <p className="g-empty">{enseignant ? "Déposez votre première vidéo, votre premier support ou votre première leçon ci-dessous." : "Le professeur n'a pas encore déposé de contenu pour ce cours."}</p>
      ) : chapitres.map((ch) => (
        <div key={ch || "_"} className="cp-chapitre">
          <h3>{ch || "Contenus du cours"}</h3>
          <ul className="cp-ressources">
            {R.filter((r) => (r.chapitre ?? "") === ch).map((r) => {
              const Ico = ICONES[r.type];
              const fichier = lien(r);
              const ouvrir = r.type === "video" || r.type === "texte" ? `${base}r=${r.id}` : fichier ?? r.url ?? "#";
              const externe = r.type !== "video" && r.type !== "texte";
              return (
                <li key={r.id} className={`cp-ressource is-${r.type} ${enCours?.id === r.id ? "is-active" : ""}`}>
                  <span className="cp-ressource-ico"><Ico size={18} /></span>
                  <div className="cp-ressource-texte">
                    {externe
                      ? <a href={ouvrir} target="_blank" rel="noopener noreferrer">{r.titre} <ExternalLink size={13} /></a>
                      : <Link href={ouvrir} scroll>{r.titre}</Link>}
                    <small>
                      {r.type === "video" ? "Vidéo" : r.type === "document" ? "Document" : r.type === "lien" ? "Lien" : "Leçon"}
                      {r.taille ? ` · ${tailleFichier(r.taille)}` : ""}
                      {r.description ? ` · ${r.description}` : ""}
                    </small>
                  </div>
                  {fichier && <a href={lien(r, true)!} className="cp-icone" aria-label={`Télécharger ${r.titre}`} title="Télécharger"><Download size={17} /></a>}
                  {enseignant && (
                    <ActionForm action={supprimerRessource} submitLabel="Retirer" className="cp-inline" submitClassName="cp-lien-btn is-danger">
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="cours" value={cours.id} />
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {enseignant && (
        <div className="g-card">
          <div className="g-card-head"><h2><PlayCircle size={18} /> Déposer un contenu</h2></div>
          <p className="g-empty">Vidéos enregistrées, supports PDF, diaporamas, liens et leçons écrites : les étudiants les consultent quand ils veulent et peuvent télécharger les fichiers.</p>
          <AjouterContenu cours={cours.id} chapitres={chapitres.filter(Boolean)} />
        </div>
      )}
    </section>
  );
}

/* ---------- DEVOIRS ---------- */
function Devoirs({ cours, D, RD, enseignant, moi, detail, base }: { cours: string; D: Devoir[]; RD: Rendu[]; enseignant: boolean; moi: string; detail?: string; base: string }) {
  const ouvert = D.find((d) => d.id === detail);
  if (enseignant && ouvert) {
    const liste = RD.filter((r) => r.devoir_id === ouvert.id);
    return (
      <section className="cp-bloc">
        <Link href={`${base}onglet=devoirs`} className="cp-retour">← Tous les devoirs</Link>
        <div className="g-card">
          <div className="g-card-head"><h2><ClipboardList size={18} /> {ouvert.titre}</h2><span className="g-status is-pending">{liste.length} rendu{liste.length > 1 ? "s" : ""}</span></div>
          {ouvert.consignes && <p className="cp-consignes">{ouvert.consignes}</p>}
        </div>
        {liste.length === 0 ? <p className="g-empty">Aucun travail rendu pour le moment.</p> : (
          <ul className="cp-rendus">
            {liste.map((r) => {
              const retard = !!ouvert.date_limite && new Date(r.updated_at) > new Date(ouvert.date_limite);
              return (
                <li key={r.id} className="g-card">
                  <div className="cp-rendu-head">
                    <strong>{r.auteur_nom ?? "Étudiant"}</strong>
                    <small>Rendu le <HeureLocale iso={r.updated_at} />{retard ? " · en retard" : ""}</small>
                    {r.corrige_le ? <span className="g-status is-ok">{r.note !== null ? `${r.note} / ${ouvert.bareme}` : "Corrigé"}</span> : <span className="g-status is-pending">À corriger</span>}
                  </div>
                  {r.commentaire && <p className="cp-consignes">{r.commentaire}</p>}
                  {r.cle && <a href={lien(r)!} target="_blank" rel="noopener noreferrer" className="cp-piece"><FileText size={15} /> {r.nom_fichier}{r.taille ? ` (${tailleFichier(r.taille)})` : ""}</a>}
                  <ActionForm action={noterRendu} submitLabel={r.corrige_le ? "Modifier la correction" : "Enregistrer la correction"} className="cp-noter" submitClassName="btn-hero-primary btn-sm">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="cours" value={cours} />
                    <label>Note / {ouvert.bareme}<input name="note" inputMode="decimal" className="g-input" defaultValue={r.note ?? ""} /></label>
                    <textarea name="appreciation" rows={2} className="g-input" defaultValue={r.appreciation ?? ""} placeholder="Appréciation, conseils…" />
                  </ActionForm>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section className="cp-bloc">
      {D.length === 0 && <p className="g-empty">Aucun devoir ni exposé pour le moment.</p>}
      <ul className="cp-devoirs">
        {D.map((d) => {
          const mien = RD.find((r) => r.devoir_id === d.id && r.auteur_id === moi);
          const nb = RD.filter((r) => r.devoir_id === d.id).length;
          const passe = dateLimiteDepassee(d);
          return (
            <li key={d.id} className={`g-card cp-devoir ${passe ? "is-passe" : ""}`}>
              <div className="cp-devoir-head">
                <span className="cp-genre">{GENRES_DEVOIR[d.genre] ?? "Devoir"}</span>
                <h3>{d.titre}</h3>
                <small>{d.date_limite ? <>À rendre avant le <HeureLocale iso={d.date_limite} />{passe ? " · date dépassée" : ""}</> : "Sans date limite"} · noté sur {d.bareme}</small>
              </div>
              {d.consignes && <p className="cp-consignes">{d.consignes}</p>}
              {d.cle && <a href={lien(d)!} target="_blank" rel="noopener noreferrer" className="cp-piece"><Download size={15} /> Sujet : {d.nom_fichier}</a>}
              {enseignant ? (
                <div className="cp-actions">
                  <Link href={`${base}onglet=devoirs&devoir=${d.id}`} className="btn-hero-primary btn-sm"><ListChecks size={15} /> Voir les {nb} travaux rendus</Link>
                  <ActionForm action={supprimerDevoir} submitLabel="Supprimer" className="cp-inline" submitClassName="cp-lien-btn is-danger">
                    <input type="hidden" name="id" value={d.id} /><input type="hidden" name="cours" value={cours} />
                  </ActionForm>
                </div>
              ) : (
                <div className="cp-mon-rendu">
                  {mien && (
                    <p className={`cp-etat ${mien.corrige_le ? "is-ok" : ""}`}>
                      <CheckCircle2 size={16} /> Rendu le <HeureLocale iso={mien.updated_at} />
                      {mien.cle && <> · <a href={lien(mien)!} target="_blank" rel="noopener noreferrer">{mien.nom_fichier}</a></>}
                    </p>
                  )}
                  {mien?.corrige_le && (
                    <div className="cp-correction">
                      <strong>{mien.note !== null ? `${mien.note} / ${d.bareme}` : "Corrigé"}</strong>
                      {mien.appreciation && <p>{mien.appreciation}</p>}
                    </div>
                  )}
                  {!mien?.corrige_le && <RendreDevoir cours={cours} devoir={d.id} dejaRendu={!!mien} commentaire={mien?.commentaire} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {enseignant && (
        <div className="g-card">
          <div className="g-card-head"><h2><ClipboardList size={18} /> Donner un devoir, un exposé ou un projet</h2></div>
          <NouveauDevoir cours={cours} />
        </div>
      )}
    </section>
  );
}

/* ---------- QUIZ ---------- */
async function Quizs({ cours, Q, T, enseignant, moi, ouvert, modifier, base }: {
  cours: string; Q: Quiz[]; T: Tentative[]; enseignant: boolean; moi: string; ouvert?: string; modifier: boolean; base: string;
}) {
  const actif = Q.find((x) => x.id === ouvert);
  if (actif && enseignant && modifier) {
    const { data: c } = await (await createClient()).from("cours_quiz_corriges").select("reponses").eq("quiz_id", actif.id).maybeSingle();
    return (
      <section className="cp-bloc">
        <Link href={`${base}onglet=quiz`} className="cp-retour">← Tous les quiz</Link>
        <div className="g-card"><div className="g-card-head"><h2><Pencil size={18} /> Modifier « {actif.titre} »</h2></div>
          <EditeurQuiz cours={cours} quiz={actif} corrige={(c?.reponses as number[][]) ?? []} />
        </div>
      </section>
    );
  }
  if (actif) {
    const miennes = T.filter((t) => t.quiz_id === actif.id && t.auteur_id === moi);
    const resultats = T.filter((t) => t.quiz_id === actif.id);
    return (
      <section className="cp-bloc">
        <Link href={`${base}onglet=quiz`} className="cp-retour">← Tous les quiz</Link>
        <div className="g-card">
          <div className="g-card-head"><h2><HelpCircle size={18} /> {actif.titre}</h2></div>
          {actif.consignes && <p className="cp-consignes">{actif.consignes}</p>}
          <PasserQuiz cours={cours} quiz={actif} restantes={enseignant ? 99 : Math.max(0, actif.tentatives_max - miennes.length)} />
        </div>
        {!enseignant && miennes.length > 0 && (
          <div className="g-card"><h3 className="cv-title">Mes résultats</h3>
            <ul className="cp-scores">{miennes.map((t) => <li key={t.id}><HeureLocale iso={t.created_at} /><strong>{t.score} / {t.total}</strong></li>)}</ul>
          </div>
        )}
        {enseignant && (
          <div className="g-card"><h3 className="cv-title"><Users size={17} /> Résultats des étudiants ({resultats.length})</h3>
            {resultats.length === 0 ? <p className="g-empty">Personne n&#39;a encore passé ce quiz.</p> : (
              <ul className="cp-scores">{resultats.map((t) => <li key={t.id}><span>{t.auteur_nom ?? "Étudiant"}</span><small><HeureLocale iso={t.created_at} /></small><strong>{t.score} / {t.total}</strong></li>)}</ul>
            )}
          </div>
        )}
      </section>
    );
  }
  const visibles = Q.filter((x) => enseignant || x.publie);
  return (
    <section className="cp-bloc">
      {visibles.length === 0 && <p className="g-empty">Aucun quiz pour le moment.</p>}
      <div className="cv-cards">
        {visibles.map((x) => {
          const miennes = T.filter((t) => t.quiz_id === x.id && t.auteur_id === moi);
          const meilleur = miennes.reduce<Tentative | null>((m, t) => (!m || t.score > m.score ? t : m), null);
          return (
            <div key={x.id} className="cv-card cp-quiz-carte">
              <div className="cv-card-top"><strong>{x.titre}</strong>{!x.publie && <span className="g-status is-muted">Brouillon</span>}</div>
              <span className="cv-card-meta">{x.questions.length} questions{x.duree_min ? ` · ${x.duree_min} min` : ""} · {x.tentatives_max} tentative{x.tentatives_max > 1 ? "s" : ""}</span>
              {meilleur && <span className="cp-etat is-ok"><CheckCircle2 size={15} /> Meilleur score : {meilleur.score} / {meilleur.total}</span>}
              <div className="cp-actions">
                <Link href={`${base}onglet=quiz&quiz=${x.id}`} className="btn-hero-primary btn-sm">{enseignant ? "Résultats et essai" : miennes.length ? "Revoir / repasser" : "Passer le quiz"}</Link>
                {enseignant && <Link href={`${base}onglet=quiz&quiz=${x.id}&modifier=1`} className="btn-hero-ghost btn-sm"><Pencil size={14} /> Modifier</Link>}
                {enseignant && (
                  <ActionForm action={basculerQuiz} submitLabel={x.publie ? "Retirer" : "Publier"} className="cp-inline" submitClassName="cp-lien-btn">
                    <input type="hidden" name="id" value={x.id} /><input type="hidden" name="cours" value={cours} /><input type="hidden" name="action" value={x.publie ? "retirer" : "publier"} />
                  </ActionForm>
                )}
                {enseignant && (
                  <ActionForm action={basculerQuiz} submitLabel="Supprimer" className="cp-inline" submitClassName="cp-lien-btn is-danger">
                    <input type="hidden" name="id" value={x.id} /><input type="hidden" name="cours" value={cours} /><input type="hidden" name="action" value="supprimer" />
                  </ActionForm>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {enseignant && (
        <div className="g-card">
          <div className="g-card-head"><h2><ListChecks size={18} /> Créer un quiz</h2></div>
          <p className="g-empty">Questions à choix unique ou multiple, corrigées automatiquement : l&#39;étudiant voit sa note et la correction dès qu&#39;il valide.</p>
          <EditeurQuiz cours={cours} />
        </div>
      )}
    </section>
  );
}

/* ---------- QUESTIONS ---------- */
function Questions({ cours, QF, enseignant, moi }: { cours: string; QF: QuestionForum[]; enseignant: boolean; moi: string }) {
  const racines = QF.filter((x) => !x.parent_id).reverse();
  return (
    <section className="cp-bloc">
      <div className="g-card">
        <div className="g-card-head"><h2><MessageSquare size={18} /> {enseignant ? "Publier une annonce ou une question" : "Poser une question au professeur"}</h2></div>
        <FormQuestion cours={cours} placeholder={enseignant ? "Annonce, précision, question pour la classe…" : "Votre question sur le cours (toute la classe verra la réponse)…"} />
      </div>
      {racines.length === 0 && <p className="g-empty">Aucune question pour le moment.</p>}
      <ul className="cp-fil">
        {racines.map((x) => {
          const reponses = QF.filter((r) => r.parent_id === x.id);
          return (
            <li key={x.id} className={`g-card cp-question ${x.resolue ? "is-resolue" : ""}`}>
              <Message m={x} cours={cours} peutGerer={enseignant || x.auteur_id === moi} />
              {reponses.length > 0 && <ul className="cp-reponses">{reponses.map((r) => <li key={r.id}><Message m={r} cours={cours} peutGerer={enseignant || r.auteur_id === moi} /></li>)}</ul>}
              <FormQuestion cours={cours} parent={x.id} placeholder="Répondre…" />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Message({ m, cours, peutGerer }: { m: QuestionForum; cours: string; peutGerer: boolean }) {
  return (
    <div className="cp-message">
      <div className="cp-message-head">
        <strong>{m.auteur_nom ?? "Membre"}</strong>
        <small><HeureLocale iso={m.created_at} /></small>
        {!m.parent_id && m.resolue && <span className="g-status is-ok">Répondu</span>}
      </div>
      <p>{m.contenu}</p>
      {m.cle && <a href={lien(m)!} target="_blank" rel="noopener noreferrer" className="cp-piece"><FileText size={14} /> {m.nom_fichier}</a>}
      {peutGerer && (
        <div className="cp-actions">
          {!m.parent_id && (
            <ActionForm action={gererQuestion} submitLabel={m.resolue ? "Rouvrir" : "Marquer répondu"} className="cp-inline" submitClassName="cp-lien-btn">
              <input type="hidden" name="id" value={m.id} /><input type="hidden" name="cours" value={cours} /><input type="hidden" name="action" value={m.resolue ? "ouverte" : "resolue"} />
            </ActionForm>
          )}
          <ActionForm action={gererQuestion} submitLabel="Supprimer" className="cp-inline" submitClassName="cp-lien-btn is-danger">
            <input type="hidden" name="id" value={m.id} /><input type="hidden" name="cours" value={cours} /><input type="hidden" name="action" value="supprimer" />
          </ActionForm>
        </div>
      )}
    </div>
  );
}

/* ---------- SUIVI (enseignant) ---------- */
function Suivi({ D, RD, Q, T }: { D: Devoir[]; RD: Rendu[]; Q: Quiz[]; T: Tentative[] }) {
  const etudiants = new Map<string, string>();
  RD.forEach((r) => etudiants.set(r.auteur_id, r.auteur_nom ?? "Étudiant"));
  T.forEach((t) => etudiants.set(t.auteur_id, t.auteur_nom ?? "Étudiant"));
  const lignes = [...etudiants.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  if (!lignes.length) return <p className="g-empty">Le suivi apparaîtra dès que les étudiants rendront des travaux ou passeront des quiz.</p>;
  return (
    <section className="g-card">
      <div className="g-card-head"><h2><Users size={18} /> Suivi des étudiants ({lignes.length})</h2></div>
      <div className="g-table-wrap">
        <table className="g-table">
          <thead>
            <tr><th>Étudiant</th>{D.map((d) => <th key={d.id}>{d.titre}<br /><small>/ {d.bareme}</small></th>)}{Q.map((x) => <th key={x.id}>Quiz : {x.titre}</th>)}</tr>
          </thead>
          <tbody>
            {lignes.map(([uid, nom]) => (
              <tr key={uid}>
                <td><strong>{nom}</strong></td>
                {D.map((d) => {
                  const r = RD.find((x) => x.devoir_id === d.id && x.auteur_id === uid);
                  return <td key={d.id}>{!r ? "—" : r.note !== null ? r.note : r.corrige_le ? "✓" : "rendu"}</td>;
                })}
                {Q.map((x) => {
                  const best = T.filter((t) => t.quiz_id === x.id && t.auteur_id === uid).reduce<Tentative | null>((m, t) => (!m || t.score > m.score ? t : m), null);
                  return <td key={x.id}>{best ? `${best.score} / ${best.total}` : "—"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

