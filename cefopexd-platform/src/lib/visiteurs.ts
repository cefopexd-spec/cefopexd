/* =============================================
   CONTRÔLE DES VISITEURS AU PORTAIL : éléments communs
   ============================================= */

export const PIECES = [
  { v: "cni", l: "Carte nationale d'identité" },
  { v: "passeport", l: "Passeport" },
  { v: "permis", l: "Permis de conduire" },
  { v: "electeur", l: "Carte d'électeur" },
  { v: "sejour", l: "Carte de séjour / consulaire" },
  { v: "professionnelle", l: "Carte professionnelle" },
  { v: "scolaire", l: "Carte d'élève ou d'étudiant" },
  { v: "autre", l: "Autre pièce avec photo" },
] as const;
export const pieceLabel = (v: string | null | undefined) => PIECES.find((p) => p.v === v)?.l ?? "Pièce d'identité";

export const MOTIFS = [
  "Renseignements sur les formations",
  "Inscription / pré-inscription",
  "Paiement de frais",
  "Rendez-vous avec la Direction",
  "Rendez-vous avec un professeur",
  "Parent d'apprenant",
  "Livraison / prestataire",
  "Partenariat / visite officielle",
  "Entretien / recrutement",
  "Autre",
] as const;

/* Le guide imprimé sous le QR code de l'affiche du portail */
export const GUIDE_VISITEUR = [
  { t: "Scannez ce QR code", d: "Ouvrez l'appareil photo de votre téléphone et visez le QR code. Touchez le lien qui apparaît. Aucun compte ni application à installer." },
  { t: "Prenez votre selfie", d: "Visage bien en face, sans lunettes de soleil ni casquette. Le gardien peut aussi prendre la photo pour vous." },
  { t: "Photographiez votre pièce", d: "Carte d'identité, passeport, permis… : le recto puis le verso, bien à plat dans le cadre." },
  { t: "Complétez et validez", d: "Nom, téléphone, motif de la visite : votre arrivée est enregistrée avec la date et l'heure exactes." },
  { t: "Gardez votre fiche", d: "Enregistrez votre fiche visiteur (PDF ou image). Elle contient votre QR code personnel." },
  { t: "En repartant, scannez à nouveau", d: "Même QR code (ou votre QR personnel) : touchez « J'enregistre ma sortie ». C'est tout." },
];

export const DEJA_VENU = "Déjà venu ? Votre téléphone vous reconnaît : seule l'heure d'arrivée ou de sortie est enregistrée.";

/* Visite telle que la renvoie le serveur au téléphone du visiteur */
export type VisitePublique = {
  numero: number; arrivee: string; depart: string | null; motif: string | null; personne_visitee: string | null;
};
export type VisiteurPublic = {
  jeton: string; nom: string; prenom: string; telephone: string | null; piece_type: string; piece_numero: string | null;
  provenance: string | null; photo: string | null; nb_visites: number; bloque: boolean;
  en_cours: VisitePublique | null; derniere: VisitePublique | null;
};

export const heureLome = (d: string | Date) =>
  new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" });
export const dateLome = (d: string | Date) =>
  new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lome" });
export const dureeVisite = (a: string, b: string | null) => {
  const m = Math.max(0, Math.round(((b ? new Date(b) : new Date()).getTime() - new Date(a).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
/* Numéro de pièce masqué sur la fiche remise au visiteur */
export const pieceMasquee = (n: string | null) => (n && n.length > 4 ? `${"•".repeat(Math.min(6, n.length - 4))}${n.slice(-4)}` : n ?? "");
