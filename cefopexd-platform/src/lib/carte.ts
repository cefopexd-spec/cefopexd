/* Lien vers la carte (Google Maps) pour un lieu ou des coordonnées GPS ; rien pour « En ligne » */
export const lienCarte = (lieu?: string | null) =>
  lieu && !/^\s*en ligne\s*$/i.test(lieu) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lieu)}` : null;
