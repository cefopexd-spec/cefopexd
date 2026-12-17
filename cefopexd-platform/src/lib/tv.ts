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
  icone?: string | null;     // pictogramme affiché au-dessus du titre
  contact?: boolean;         // scène finale « Contactez-nous » (ajoutée automatiquement)
};

/* Habillage d'une vidéo produite au studio */
export type ModeleVideo = "classique" | "centre" | "journal" | "partage" | "affiche";
export type ThemeVideo = "cefopexd" | "nuit" | "clair" | "festif" | "elegant";
export type StyleMusique = "dynamique" | "inspirant" | "calme" | "festif";
export type MusiqueVideo =
  | { type: "auto"; style: StyleMusique; volume: number }
  | { type: "fichier"; url: string; nom: string; volume: number }
  | { type: "aucune" };
export type ContactsVideo = {
  bandeau: boolean;          // coordonnées en bas de chaque scène
  finale: boolean;           // scène « Contactez-nous » à la fin
  telephone?: string; whatsapp?: string; email?: string; site?: string; adresse?: string;
};
export type Composition = {
  scenes: Scene[];
  modele?: ModeleVideo; theme?: ThemeVideo; musique?: MusiqueVideo; contacts?: ContactsVideo; defilant?: string | null;
};

export const MODELES_VIDEO: Record<ModeleVideo, { nom: string; aide: string }> = {
  classique: { nom: "Classique", aide: "Texte à gauche sur l'image" },
  centre: { nom: "Titre centré", aide: "Grand titre au milieu de l'écran" },
  journal: { nom: "Journal TV", aide: "Bandeau d'information en bas" },
  partage: { nom: "Écran partagé", aide: "Texte à gauche, image à droite" },
  affiche: { nom: "Publicité", aide: "Gros titre, message en badge" },
};
export const THEMES_VIDEO: Record<ThemeVideo, { nom: string; fond: string; texte: string; accent: string; police: string; clair?: boolean }> = {
  cefopexd: { nom: "Bleu CeFoPExD", fond: "5, 11, 71", texte: "#FFFFFF", accent: "#0B22D6", police: "'Plus Jakarta Sans', system-ui, sans-serif" },
  nuit: { nom: "Nuit et or", fond: "6, 6, 10", texte: "#FFFFFF", accent: "#E0A800", police: "'Plus Jakarta Sans', system-ui, sans-serif" },
  clair: { nom: "Clair moderne", fond: "255, 255, 255", texte: "#0F1535", accent: "#0B22D6", police: "'Plus Jakarta Sans', system-ui, sans-serif", clair: true },
  festif: { nom: "Festif", fond: "59, 10, 87", texte: "#FFFFFF", accent: "#FDA603", police: "'Plus Jakarta Sans', system-ui, sans-serif" },
  elegant: { nom: "Élégant", fond: "16, 20, 24", texte: "#F5EFE6", accent: "#C9A46A", police: "Georgia, 'Times New Roman', serif" },
};
export const STYLES_MUSIQUE: Record<StyleMusique, string> = {
  dynamique: "Dynamique (publicité)", inspirant: "Inspirant", calme: "Calme", festif: "Festif (percussions)",
};
export const ICONES_VIDEO = ["🎓", "💻", "⚙️", "🌱", "☀️", "🇩🇪", "📅", "📍", "📞", "✉️", "🏆", "⭐", "🔥", "🎉", "📢", "✅", "🤝", "💡", "🛠️", "📚"];
export const MUSIQUE_DEFAUT: MusiqueVideo = { type: "auto", style: "dynamique", volume: 45 };

/* Scènes à jouer : celles de l'auteur, puis la scène « Contactez-nous » si elle est demandée */
export function scenesAJouer(c: Composition | null | undefined): Scene[] {
  const scenes = c?.scenes ?? [];
  const k = c?.contacts;
  if (!k?.finale || !scenes.length) return scenes;
  const lignes = [k.telephone && `Tél. ${k.telephone}`, k.whatsapp && `WhatsApp ${k.whatsapp}`, k.email, k.site, k.adresse].filter(Boolean).join("  ·  ");
  return [...scenes, { titre: "Contactez-nous", texte: lignes, duree: 7, image: scenes[0]?.image ?? null, video: null, couleur: scenes[0]?.couleur, animation: "fixe", icone: "📞", contact: true }];
}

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
