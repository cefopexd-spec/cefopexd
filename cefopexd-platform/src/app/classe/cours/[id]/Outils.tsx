"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle, CheckCircle, CheckCircle2, Loader2, Maximize, Minimize, Paperclip, Plus, Send, Trash2, Upload, XCircle,
} from "lucide-react";
import { envoyerFichier, type FichierPartage } from "@/lib/envoi-fichier";
import { usePleinEcran } from "@/lib/plein-ecran";
import { GENRES_DEVOIR, type Quiz } from "@/lib/campus";
import { ajouterRessource, creerDevoir, enregistrerQuiz, poserQuestion, rendreDevoir, soumettreQuiz } from "../actions";

type Etat = { erreur?: string; ok?: string };

function Message({ etat }: { etat: Etat }) {
  if (etat.erreur) return <div className="form-error" role="alert"><AlertCircle size={18} /><span>{etat.erreur}</span></div>;
  if (etat.ok) return <div className="form-ok" role="status"><CheckCircle size={18} /><span>{etat.ok}</span></div>;
  return null;
}

/* Choix d'un fichier + envoi direct vers le stockage (R2 ou Supabase) dans le dossier du cours */
function useEnvoi(cours: string) {
  const [progres, setProgres] = useState<number | null>(null);
  const envoyer = async (f: File | null | undefined): Promise<FichierPartage | null> => {
    if (!f) return null;
    setProgres(0);
    try { return await envoyerFichier(f, "cours", cours, setProgres); } finally { setProgres(null); }
  };
  return { progres, envoyer };
}

function ChoixFichier({ nom, accept, libelle, fichier, setFichier }: {
  nom: string; accept?: string; libelle: string; fichier: File | null; setFichier: (f: File | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="cp-fichier">
      <input ref={ref} id={nom} type="file" accept={accept} hidden onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
      <button type="button" className="btn-hero-ghost btn-sm" onClick={() => ref.current?.click()}><Paperclip size={15} /> {libelle}</button>
      {fichier && (
        <span className="cp-fichier-nom">{fichier.name} <small>({Math.max(1, Math.round(fichier.size / 1024 / 1024 * 10) / 10)} Mo)</small>
          <button type="button" aria-label="Retirer le fichier" onClick={() => { setFichier(null); if (ref.current) ref.current.value = ""; }}><XCircle size={15} /></button>
        </span>
      )}
    </div>
  );
}

const enIso = (local: string) => (local ? new Date(local).toISOString() : "");

/* =============================================
   LECTEUR DU CAMPUS — occupe toute la largeur, plein écran réel (fond noir, sans bandeau)
   ============================================= */
export function LecteurCours({ src, integre, titre }: { src?: string; integre?: string; titre: string }) {
  const boite = useRef<HTMLDivElement>(null);
  const { plein, css, basculer } = usePleinEcran(boite);
  return (
    <div ref={boite} className={`cp-lecteur ${css ? "is-plein" : ""}`}>
      {integre
        ? <iframe src={integre} title={titre} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen />
        : <video src={src} controls playsInline preload="metadata" />}
      <button type="button" className="cp-lecteur-plein" onClick={basculer} aria-label={plein ? "Quitter le plein écran" : "Plein écran"}>
        {plein ? <Minimize size={18} /> : <Maximize size={18} />}
      </button>
    </div>
  );
}

/* =============================================
   DÉPOSER UN CONTENU (enseignant)
   ============================================= */
export function AjouterContenu({ cours, chapitres }: { cours: string; chapitres: string[] }) {
  const router = useRouter();
  const { progres, envoyer } = useEnvoi(cours);
  const [type, setType] = useState<"video" | "document" | "lien" | "texte">("video");
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<Etat>({});
  const [occupe, setOccupe] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const valider = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setOccupe(true); setEtat({});
    try {
      const depose = type === "video" || type === "document" ? await envoyer(fichier) : null;
      const r = await ajouterRessource(cours, {
        type, fichier: depose,
        chapitre: String(fd.get("chapitre") ?? ""), titre: String(fd.get("titre") ?? ""), description: String(fd.get("description") ?? ""),
        url: String(fd.get("url") ?? ""), contenu: String(fd.get("contenu") ?? ""), ordre: Number(fd.get("ordre") ?? 0),
      });
      setEtat(r);
      if (!r.erreur) { form.current?.reset(); setFichier(null); router.refresh(); }
    } catch (err) {
      setEtat({ erreur: err instanceof Error ? err.message : "Envoi impossible." });
    } finally { setOccupe(false); }
  };

  return (
    <form ref={form} onSubmit={valider} className="g-form cp-form">
      <div className="cp-types" role="radiogroup" aria-label="Type de contenu">
        {([["video", "Vidéo"], ["document", "Document"], ["lien", "Lien"], ["texte", "Leçon écrite"]] as const).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={type === v} className={type === v ? "is-on" : ""} onClick={() => setType(v)}>{l}</button>
        ))}
      </div>
      <div className="form-grid">
        <label className="field"><span>Chapitre</span>
          <input name="chapitre" list="cp-chapitres" maxLength={160} placeholder="Ex. : Chapitre 1 — Introduction" />
          <datalist id="cp-chapitres">{chapitres.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="field"><span>Ordre dans le chapitre</span><input name="ordre" type="number" min={0} max={9999} defaultValue={0} /></label>
        <label className="field field-full"><span>Titre {type === "video" || type === "document" ? "(par défaut : nom du fichier)" : <em>*</em>}</span>
          <input name="titre" maxLength={200} required={type === "lien" || type === "texte"} placeholder="Ex. : Les principes comptables" />
        </label>
        {(type === "video" || type === "document") && (
          <div className="field field-full">
            <ChoixFichier nom="cp-fichier" accept={type === "video" ? "video/*" : undefined} fichier={fichier} setFichier={setFichier}
              libelle={type === "video" ? "Choisir la vidéo du cours" : "Choisir le document (PDF, Word, PowerPoint, Excel…)"} />
            <input name="url" type="url" className="g-input" placeholder={type === "video" ? "…ou lien YouTube / Vimeo / vidéo https://" : "…ou lien https:// vers le document"} />
          </div>
        )}
        {type === "lien" && <label className="field field-full"><span>Adresse <em>*</em></span><input name="url" type="url" required placeholder="https://" /></label>}
        {type === "texte" && <label className="field field-full"><span>Leçon <em>*</em></span><textarea name="contenu" rows={8} maxLength={20000} required placeholder="Rédigez la leçon : notions, exemples, exercices…" /></label>}
        <label className="field field-full"><span>Description</span><textarea name="description" rows={2} maxLength={2000} placeholder="Ce que l'étudiant doit retenir, durée, consignes…" /></label>
      </div>
      <Message etat={etat} />
      <button type="submit" className="btn-hero-primary btn-sm" disabled={occupe}>
        {occupe ? <><Loader2 size={15} className="spin" /> {progres !== null ? `Envoi… ${progres}%` : "Enregistrement…"}</> : <><Upload size={15} /> Déposer le contenu</>}
      </button>
    </form>
  );
}

/* =============================================
   DONNER UN DEVOIR / EXPOSÉ (enseignant)
   ============================================= */
export function NouveauDevoir({ cours }: { cours: string }) {
  const router = useRouter();
  const { progres, envoyer } = useEnvoi(cours);
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<Etat>({});
  const [occupe, setOccupe] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const valider = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setOccupe(true); setEtat({});
    try {
      const sujet = await envoyer(fichier);
      const r = await creerDevoir(cours, {
        titre: String(fd.get("titre") ?? ""), consignes: String(fd.get("consignes") ?? ""), genre: String(fd.get("genre") ?? "devoir"),
        date_limite: enIso(String(fd.get("date_limite") ?? "")), bareme: Number(fd.get("bareme") ?? 20), fichier: sujet,
      });
      setEtat(r);
      if (!r.erreur) { form.current?.reset(); setFichier(null); router.refresh(); }
    } catch (err) {
      setEtat({ erreur: err instanceof Error ? err.message : "Envoi impossible." });
    } finally { setOccupe(false); }
  };

  return (
    <form ref={form} onSubmit={valider} className="g-form cp-form">
      <div className="form-grid">
        <label className="field field-full"><span>Intitulé <em>*</em></span><input name="titre" required minLength={2} maxLength={200} placeholder="Ex. : Exposé sur le bilan comptable" /></label>
        <label className="field"><span>Nature</span>
          <select name="genre" defaultValue="devoir">{Object.entries(GENRES_DEVOIR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field"><span>À rendre avant le</span><input name="date_limite" type="datetime-local" /></label>
        <label className="field"><span>Noté sur</span><input name="bareme" type="number" min={1} max={1000} step="0.5" defaultValue={20} /></label>
        <label className="field field-full"><span>Consignes</span><textarea name="consignes" rows={5} maxLength={8000} placeholder="Travail attendu, format, nombre de pages, travail individuel ou en groupe…" /></label>
        <div className="field field-full"><ChoixFichier nom="cp-sujet" libelle="Joindre un sujet (facultatif)" fichier={fichier} setFichier={setFichier} /></div>
      </div>
      <Message etat={etat} />
      <button type="submit" className="btn-hero-primary btn-sm" disabled={occupe}>
        {occupe ? <><Loader2 size={15} className="spin" /> {progres !== null ? `Envoi… ${progres}%` : "Publication…"}</> : <><Plus size={15} /> Publier le devoir</>}
      </button>
    </form>
  );
}

/* =============================================
   RENDRE SON TRAVAIL (étudiant)
   ============================================= */
export function RendreDevoir({ cours, devoir, dejaRendu, commentaire }: { cours: string; devoir: string; dejaRendu: boolean; commentaire?: string | null }) {
  const router = useRouter();
  const { progres, envoyer } = useEnvoi(cours);
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<Etat>({});
  const [occupe, setOccupe] = useState(false);
  const [ouvert, setOuvert] = useState(!dejaRendu);

  if (!ouvert) return <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setOuvert(true)}>Modifier mon travail</button>;

  const valider = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setOccupe(true); setEtat({});
    try {
      const f = await envoyer(fichier);
      const r = await rendreDevoir(cours, devoir, { commentaire: String(fd.get("commentaire") ?? ""), fichier: f });
      setEtat(r);
      if (!r.erreur) { setFichier(null); router.refresh(); }
    } catch (err) {
      setEtat({ erreur: err instanceof Error ? err.message : "Envoi impossible." });
    } finally { setOccupe(false); }
  };
  return (
    <form onSubmit={valider} className="g-form cp-rendre">
      <textarea name="commentaire" rows={3} maxLength={8000} className="g-input" defaultValue={commentaire ?? ""} placeholder="Votre réponse ou un mot pour le professeur…" />
      <ChoixFichier nom={`cp-rendu-${devoir}`} libelle={dejaRendu ? "Remplacer mon fichier" : "Joindre mon travail (PDF, Word, diaporama…)"} fichier={fichier} setFichier={setFichier} />
      <Message etat={etat} />
      <button type="submit" className="btn-hero-red btn-sm" disabled={occupe}>
        {occupe ? <><Loader2 size={15} className="spin" /> {progres !== null ? `Envoi… ${progres}%` : "Envoi…"}</> : <><Send size={15} /> {dejaRendu ? "Mettre à jour" : "Rendre mon travail"}</>}
      </button>
    </form>
  );
}

/* =============================================
   CRÉER / MODIFIER UN QUIZ (enseignant)
   ============================================= */
type QSaisie = { texte: string; choix: string[]; bonnes: number[]; points: number };
const VIDE = (): QSaisie => ({ texte: "", choix: ["", ""], bonnes: [], points: 1 });

export function EditeurQuiz({ cours, quiz, corrige, surFin }: { cours: string; quiz?: Quiz; corrige?: number[][]; surFin?: () => void }) {
  const router = useRouter();
  const [titre, setTitre] = useState(quiz?.titre ?? "");
  const [consignes, setConsignes] = useState(quiz?.consignes ?? "");
  const [duree, setDuree] = useState(quiz?.duree_min ? String(quiz.duree_min) : "");
  const [tentatives, setTentatives] = useState(String(quiz?.tentatives_max ?? 1));
  const [questions, setQuestions] = useState<QSaisie[]>(
    quiz?.questions?.length ? quiz.questions.map((q, i) => ({ texte: q.texte, choix: q.choix, points: q.points, bonnes: corrige?.[i] ?? [] })) : [VIDE()],
  );
  const [etat, setEtat] = useState<Etat>({});
  const [occupe, setOccupe] = useState(false);

  const maj = (i: number, f: (q: QSaisie) => QSaisie) => setQuestions((l) => l.map((q, j) => (j === i ? f(q) : q)));
  const enregistrer = async (publie: boolean) => {
    setOccupe(true); setEtat({});
    const r = await enregistrerQuiz(cours, { id: quiz?.id, titre, consignes, duree_min: duree ? Number(duree) : null, tentatives_max: Number(tentatives), publie, questions });
    setOccupe(false); setEtat(r);
    if (!r.erreur) { router.refresh(); if (!quiz) { setTitre(""); setConsignes(""); setQuestions([VIDE()]); } surFin?.(); }
  };

  return (
    <div className="g-form cp-form cp-quiz-edit">
      <div className="form-grid">
        <label className="field field-full"><span>Titre du quiz <em>*</em></span><input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={200} placeholder="Ex. : Quiz du chapitre 2" /></label>
        <label className="field"><span>Durée (minutes, facultatif)</span><input type="number" min={1} max={300} value={duree} onChange={(e) => setDuree(e.target.value)} placeholder="Sans limite" /></label>
        <label className="field"><span>Tentatives autorisées</span><input type="number" min={1} max={20} value={tentatives} onChange={(e) => setTentatives(e.target.value)} /></label>
        <label className="field field-full"><span>Consignes</span><textarea rows={2} value={consignes} onChange={(e) => setConsignes(e.target.value)} maxLength={4000} /></label>
      </div>
      <ol className="cp-quiz-questions">
        {questions.map((q, i) => (
          <li key={i} className="cp-quiz-q">
            <div className="cp-quiz-q-head">
              <strong>Question {i + 1}</strong>
              <label>Points <input type="number" min={0.5} max={100} step="0.5" value={q.points} onChange={(e) => maj(i, (x) => ({ ...x, points: Number(e.target.value) }))} /></label>
              {questions.length > 1 && <button type="button" className="cp-icone" aria-label="Retirer la question" onClick={() => setQuestions((l) => l.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
            </div>
            <textarea rows={2} className="g-input" value={q.texte} onChange={(e) => maj(i, (x) => ({ ...x, texte: e.target.value }))} placeholder="Énoncé de la question" />
            <p className="field-hint">Cochez la ou les bonnes réponses.</p>
            {q.choix.map((c, k) => (
              <div key={k} className="cp-quiz-choix">
                <input type="checkbox" aria-label={`Choix ${k + 1} correct`} checked={q.bonnes.includes(k)}
                  onChange={(e) => maj(i, (x) => ({ ...x, bonnes: e.target.checked ? [...x.bonnes, k] : x.bonnes.filter((b) => b !== k) }))} />
                <input className="g-input" value={c} placeholder={`Choix ${k + 1}`} onChange={(e) => maj(i, (x) => ({ ...x, choix: x.choix.map((y, m) => (m === k ? e.target.value : y)) }))} />
                {q.choix.length > 2 && (
                  <button type="button" className="cp-icone" aria-label="Retirer ce choix"
                    onClick={() => maj(i, (x) => ({ ...x, choix: x.choix.filter((_, m) => m !== k), bonnes: x.bonnes.filter((b) => b !== k).map((b) => (b > k ? b - 1 : b)) }))}><XCircle size={16} /></button>
                )}
              </div>
            ))}
            {q.choix.length < 10 && <button type="button" className="cp-lien-btn" onClick={() => maj(i, (x) => ({ ...x, choix: [...x.choix, ""] }))}><Plus size={14} /> Ajouter un choix</button>}
          </li>
        ))}
      </ol>
      <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setQuestions((l) => [...l, VIDE()])}><Plus size={15} /> Ajouter une question</button>
      <Message etat={etat} />
      <div className="cp-actions">
        <button type="button" className="btn-hero-primary btn-sm" disabled={occupe} onClick={() => enregistrer(true)}>{occupe ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />} Publier le quiz</button>
        <button type="button" className="btn-hero-ghost btn-sm" disabled={occupe} onClick={() => enregistrer(false)}>Enregistrer en brouillon</button>
      </div>
    </div>
  );
}

/* =============================================
   PASSER UN QUIZ (étudiant) — correction immédiate par le serveur
   ============================================= */
export function PasserQuiz({ cours, quiz, restantes }: { cours: string; quiz: Quiz; restantes: number }) {
  const router = useRouter();
  const [commence, setCommence] = useState(false);
  const [reponses, setReponses] = useState<number[][]>(() => quiz.questions.map(() => []));
  const [resultat, setResultat] = useState<{ score: number; total: number; corrige: number[][]; restantes: number } | null>(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [reste, setReste] = useState<number | null>(null);
  const envoye = useRef(false);

  const envoyer = async () => {
    if (envoye.current) return;
    envoye.current = true;
    setOccupe(true); setErreur("");
    const r = await soumettreQuiz(cours, quiz.id, reponses);
    setOccupe(false);
    if (r.erreur) { setErreur(r.erreur); envoye.current = false; return; }
    setResultat(r as { score: number; total: number; corrige: number[][]; restantes: number });
    router.refresh();
  };
  const envoyerRef = useRef(envoyer);
  useEffect(() => { envoyerRef.current = envoyer; });

  useEffect(() => {
    if (!commence || !quiz.duree_min || resultat) return;
    const fin = Date.now() + quiz.duree_min * 60000;
    const tic = () => {
      const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
      setReste(s);
      if (s === 0) void envoyerRef.current();
    };
    tic();
    const id = window.setInterval(tic, 1000);
    return () => window.clearInterval(id);
  }, [commence, quiz.duree_min, resultat]);

  if (!commence && !resultat) {
    return (
      <div className="cp-quiz-depart">
        <p>{quiz.questions.length} question{quiz.questions.length > 1 ? "s" : ""}{quiz.duree_min ? ` · ${quiz.duree_min} min` : " · sans limite de temps"} · {restantes} tentative{restantes > 1 ? "s" : ""} restante{restantes > 1 ? "s" : ""}</p>
        <button type="button" className="btn-hero-red btn-sm" disabled={restantes <= 0} onClick={() => { envoye.current = false; setReponses(quiz.questions.map(() => [])); setCommence(true); }}>
          {restantes <= 0 ? "Plus de tentative disponible" : "Commencer le quiz"}
        </button>
      </div>
    );
  }

  const choisir = (i: number, k: number, multiple: boolean) => {
    if (resultat) return;
    setReponses((l) => l.map((r, j) => (j !== i ? r : multiple ? (r.includes(k) ? r.filter((x) => x !== k) : [...r, k]) : [k])));
  };
  return (
    <div className="cp-quiz-passe">
      {reste !== null && !resultat && <div className={`cp-chrono ${reste < 60 ? "is-urgent" : ""}`} role="timer">{Math.floor(reste / 60)}:{String(reste % 60).padStart(2, "0")}</div>}
      {resultat && (
        <div className="cp-score">
          <strong>{resultat.score} / {resultat.total}</strong>
          <span>{Math.round((resultat.score / Math.max(1, resultat.total)) * 100)} % de bonnes réponses</span>
        </div>
      )}
      <ol className="cp-quiz-questions">
        {quiz.questions.map((q, i) => {
          const bon = resultat?.corrige?.[i] ?? [];
          const juste = resultat ? [...reponses[i]].sort().join() === [...bon].sort().join() : null;
          return (
            <li key={i} className={`cp-quiz-q ${juste === true ? "is-juste" : juste === false ? "is-faux" : ""}`}>
              <div className="cp-quiz-q-head"><strong>{i + 1}. {q.texte}</strong><small>{q.points} pt{q.points > 1 ? "s" : ""}{q.multiple ? " · plusieurs réponses" : ""}</small></div>
              {q.choix.map((c, k) => (
                <label key={k} className={`cp-quiz-rep ${resultat && bon.includes(k) ? "is-bonne" : ""} ${resultat && reponses[i].includes(k) && !bon.includes(k) ? "is-erreur" : ""}`}>
                  <input type={q.multiple ? "checkbox" : "radio"} name={`q${i}`} checked={reponses[i].includes(k)} onChange={() => choisir(i, k, q.multiple)} disabled={!!resultat} />
                  <span>{c}</span>
                </label>
              ))}
            </li>
          );
        })}
      </ol>
      {erreur && <div className="form-error" role="alert"><AlertCircle size={18} /><span>{erreur}</span></div>}
      {!resultat
        ? <button type="button" className="btn-hero-red btn-sm" disabled={occupe} onClick={envoyer}>{occupe ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Valider mes réponses</button>
        : <button type="button" className="btn-hero-ghost btn-sm" onClick={() => { setResultat(null); setCommence(false); setReste(null); }}>{resultat.restantes > 0 ? "Recommencer plus tard" : "Fermer"}</button>}
    </div>
  );
}

/* =============================================
   POSER UNE QUESTION / RÉPONDRE
   ============================================= */
export function FormQuestion({ cours, parent, placeholder }: { cours: string; parent?: string; placeholder: string }) {
  const router = useRouter();
  const { progres, envoyer } = useEnvoi(cours);
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<Etat>({});
  const [occupe, setOccupe] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const valider = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setOccupe(true); setEtat({});
    try {
      const f = await envoyer(fichier);
      const r = await poserQuestion(cours, { contenu: String(fd.get("contenu") ?? ""), parent_id: parent ?? null, fichier: f });
      setEtat(r.erreur ? r : {});
      if (!r.erreur) { form.current?.reset(); setFichier(null); router.refresh(); }
    } catch (err) {
      setEtat({ erreur: err instanceof Error ? err.message : "Envoi impossible." });
    } finally { setOccupe(false); }
  };
  return (
    <form ref={form} onSubmit={valider} className={`cp-question-form ${parent ? "is-reponse" : ""}`}>
      <textarea name="contenu" rows={parent ? 2 : 3} maxLength={4000} required className="g-input" placeholder={placeholder} />
      <div className="cp-actions">
        <ChoixFichier nom={`cp-q-${parent ?? "racine"}`} libelle="Pièce jointe" fichier={fichier} setFichier={setFichier} />
        <button type="submit" className="btn-hero-primary btn-sm" disabled={occupe}>
          {occupe ? <><Loader2 size={15} className="spin" /> {progres !== null ? `${progres}%` : ""}</> : <><Send size={15} /> {parent ? "Répondre" : "Envoyer la question"}</>}
        </button>
      </div>
      <Message etat={etat} />
    </form>
  );
}
