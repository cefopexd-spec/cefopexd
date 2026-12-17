/* =============================================
   CEFOPEXD CAMPUS — types et libellés de la plateforme des cours en ligne
   ============================================= */
export type AccesCours = "enseignant" | "etudiant" | "lecteur";

export type Cours = {
  id: string; titre: string; description: string | null; objectifs: string | null;
  filiere_id: string | null; matiere_id: string | null; niveau: string | null; couleur: string;
  professeur_id: string; professeur_nom: string | null; publie: boolean; created_at: string; updated_at: string;
  filieres?: { nom: string } | null; matieres?: { nom: string } | null;
};
export const SELECT_COURS = "id, titre, description, objectifs, filiere_id, matiere_id, niveau, couleur, professeur_id, professeur_nom, publie, created_at, updated_at, filieres(nom), matieres(nom)";

export type Ressource = {
  id: string; cours_id: string; chapitre: string | null; titre: string; description: string | null;
  type: "video" | "document" | "lien" | "texte"; cle: string | null; stockage: string | null; nom_fichier: string | null;
  mime: string | null; taille: number | null; url: string | null; contenu: string | null; ordre: number; created_at: string;
};

export type Devoir = {
  id: string; cours_id: string; titre: string; consignes: string | null; genre: string; date_limite: string | null;
  bareme: number; cle: string | null; stockage: string | null; nom_fichier: string | null; created_at: string;
};

export type Rendu = {
  id: string; devoir_id: string; auteur_id: string; auteur_nom: string | null; commentaire: string | null;
  cle: string | null; stockage: string | null; nom_fichier: string | null; taille: number | null;
  note: number | null; appreciation: string | null; corrige_le: string | null; created_at: string; updated_at: string;
};

export type QuestionQuiz = { texte: string; choix: string[]; points: number; multiple: boolean };
export type Quiz = {
  id: string; cours_id: string; titre: string; consignes: string | null; questions: QuestionQuiz[];
  duree_min: number | null; tentatives_max: number; publie: boolean; created_at: string;
};
export type Tentative = { id: string; quiz_id: string; auteur_id: string; auteur_nom: string | null; score: number; total: number; created_at: string };

export type QuestionForum = {
  id: string; cours_id: string; parent_id: string | null; auteur_id: string; auteur_nom: string | null; contenu: string;
  cle: string | null; stockage: string | null; nom_fichier: string | null; resolue: boolean; created_at: string;
};

export const GENRES_DEVOIR: Record<string, string> = { devoir: "Devoir", expose: "Exposé", exercice: "Exercice", projet: "Projet" };

export const ONGLETS_COURS = [
  { cle: "contenus", label: "Contenus" },
  { cle: "directs", label: "Cours en direct" },
  { cle: "devoirs", label: "Devoirs & exposés" },
  { cle: "quiz", label: "Quiz" },
  { cle: "questions", label: "Questions" },
] as const;
export type OngletCours = (typeof ONGLETS_COURS)[number]["cle"] | "suivi";

export const COULEURS_COURS = ["#0B22D6", "#138800", "#D01B00", "#C27C00", "#6B2FD6", "#0E8A8A", "#B0207A", "#050B47"];

/* Une vidéo YouTube, Vimeo ou un fichier vidéo direct peut être lu dans le lecteur du Campus */
export function lienIntegre(url: string): string | null {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    if (h === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
    if (h === "youtube.com") {
      const v = u.searchParams.get("v") ?? u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
      return v ? `https://www.youtube-nocookie.com/embed/${v}` : null;
    }
    if (h === "vimeo.com") {
      const v = u.pathname.match(/\/(\d+)/)?.[1];
      return v ? `https://player.vimeo.com/video/${v}` : null;
    }
  } catch { /* lien invalide */ }
  return null;
}
export const estVideoDirecte = (url: string) => /\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url);

export const dateLimiteDepassee = (d: Devoir) => !!d.date_limite && new Date(d.date_limite).getTime() < Date.now();
