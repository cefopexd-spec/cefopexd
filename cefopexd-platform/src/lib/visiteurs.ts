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
/* Format du cadre photo selon la pièce (largeur / hauteur) ; null = format libre */
export const FORMAT_PIECE: Record<string, number | null> = {
  cni: 85.6 / 54, permis: 85.6 / 54, electeur: 85.6 / 54, sejour: 85.6 / 54, professionnelle: 85.6 / 54, scolaire: 85.6 / 54,
  passeport: 125 / 88, autre: null,
};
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
  { t: "Scannez ce QR code", d: "Ouvrez l'appareil photo de votre téléphone, visez le QR code et touchez le lien. Aucun compte, aucune application." },
  { t: "Selfie guidé", d: "Visage dans l'ovale : il devient vert quand tout est bon et la photo se prend toute seule. Le gardien peut la prendre pour vous." },
  { t: "Photographiez votre pièce", d: "Choisissez la pièce (carte, passeport, permis…), photographiez le recto puis le verso et ajustez les 4 coins." },
  { t: "Tout se remplit seul", d: "Nom, prénom, type et numéro de la pièce sont lus automatiquement. Vérifiez, complétez seulement les cases en rouge." },
  { t: "Validez et gardez votre fiche", d: "Votre arrivée est enregistrée à la minute près. Enregistrez votre fiche (PDF ou image) avec votre QR personnel." },
  { t: "En repartant, scannez à nouveau", d: "Touchez « J'enregistre ma sortie ». À votre prochaine visite, seule l'arrivée vous est demandée." },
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
