/* Lien protégé vers un fichier partagé (utilisable côté serveur comme côté navigateur) */
export const lienFichierServeur = (cle: string, stockage: string, nom?: string | null, telecharger = false) =>
  `/api/fichiers/lire?cle=${encodeURIComponent(cle)}&s=${stockage}${nom ? `&nom=${encodeURIComponent(nom)}` : ""}${telecharger ? "&dl=1" : ""}`;
