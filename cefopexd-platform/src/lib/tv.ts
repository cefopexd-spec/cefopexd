/* =============================================
   CEFOPEXD TV : types et libellés partagés (site, gestion, studio)
   ============================================= */
import { lienFichierServeur } from "@/lib/lien-fichier";

export const TV = { nom: "CeFoPExD TV", slogan: "La chaîne du CeFoPExD", href: "/tv" };

export type Scene = {
  image?: string | null;     // URL d'image (médiathèque du site ou image importée)
  video?: string | null;     // URL d'une vidéo importée (lue pendant la scène)
  titre: string;
  texte?: string | null;
  duree: number;             // secondes
  couleur?: string | null;   // couleur d'accent de la scène
  animation?: "zoom" | "glisse" | "fixe";
};
export type Composition = { scenes: Scene[] };

export type ContenuTV = {
  id: string;
  titre: string;
  description: string | null;
  type: "composition" | "video" | "image";
  categorie: string;
  etiquette: "une" | "actualite" | "nouveau" | null;
  composition: Composition | null;
  fichier_cle: string | null;
  fichier_stockage: string | null;
  fichier_nom: string | null;
  fichier_mime: string | null;
  url_publique: string | null;
  miniature: string | null;
  filiere: string | null;
  auteur_id?: string | null;
  auteur_nom: string | null;
  statut: string;
  ordre: number;
  vues: number;
  duree_s: number | null;
  publie_le: string | null;
  created_at: string;
};
export type MessageBandeau = { id: string; texte: string; position: "haut" | "bas"; lien: string | null; actif: boolean; ordre: number; fin: string | null };
export type DirectTV = { id: string; titre: string; theme: string | null; statut: string; debut: string; code: string };

export const CHAMPS_CONTENU =
  "id, titre, description, type, categorie, etiquette, composition, fichier_cle, fichier_stockage, fichier_nom, fichier_mime, url_publique, miniature, filiere, auteur_id, auteur_nom, statut, ordre, vues, duree_s, publie_le, created_at";

export const ETIQUETTES: Record<string, { label: string; className: string }> = {
  une: { label: "À la une", className: "is-une" },
  actualite: { label: "Actualité", className: "is-actu" },
  nouveau: { label: "Nouveau", className: "is-nouveau" },
};
export const CATEGORIES_TV: Record<string, string> = {
  centre: "Le centre",
  filiere: "Filières",
  etudiant: "Œuvres des étudiants",
  evenement: "Événements",
  pub: "Annonces",
};
export const STATUTS_TV: Record<string, { label: string; className: string }> = {
  brouillon: { label: "Brouillon", className: "is-muted" },
  en_attente: { label: "À valider", className: "is-pending" },
  publie: { label: "Publié", className: "is-ok" },
  masque: { label: "Masqué", className: "is-ko" },
};

/* Couleurs du logo pour les scènes */
export const COULEURS_SCENE = [
  { valeur: "#0B22D6", nom: "Bleu CeFoPExD" },
  { valeur: "#D01B00", nom: "Rouge PExD" },
  { valeur: "#138800", nom: "Vert CeFo" },
  { valeur: "#E08F00", nom: "Orange" },
  { valeur: "#050B47", nom: "Bleu nuit" },
];

/* Lien de lecture d'un fichier de la chaîne (public dès que le contenu est publié) */
export const lienMediaTV = (cle: string, stockage: string | null, nom?: string | null, telecharger = false) =>
  lienFichierServeur(cle, stockage ?? "r2", nom, telecharger);

export function sourceContenu(c: Pick<ContenuTV, "url_publique" | "fichier_cle" | "fichier_stockage" | "fichier_nom">) {
  if (c.url_publique) return c.url_publique;
  if (c.fichier_cle) return lienMediaTV(c.fichier_cle, c.fichier_stockage, c.fichier_nom);
  return null;
}

export const dureeComposition = (c: Composition | null) => (c?.scenes ?? []).reduce((s, x) => s + (Number(x.duree) || 0), 0);

export const texteDureeTV = (s: number | null | undefined) => {
  if (!s) return "";
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min ${String(r).padStart(2, "0")}` : `${r} s`;
};
