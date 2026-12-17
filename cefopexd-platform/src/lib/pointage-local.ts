"use client";

/* =============================================
   POINTAGE SUR LE TÉLÉPHONE, MÊME SANS INTERNET
   - la carte du membre est gardée sur le téléphone (nom, statut, photo) ;
   - un pointage fait sans connexion est gardé avec son heure, sa position GPS
     et un identifiant unique, puis envoyé dès le retour d'Internet (sans doublon).
   Lomé est à l'heure UTC toute l'année : le jour local est la date UTC.
   ============================================= */
export type CarteMembre = {
  uid: string;
  nom: string;
  statut: string;          // ex. « Professeur / formateur », « Apprenant »
  detail: string;          // filière, service…
  matricule: string | null;
  photo: string | null;    // image gardée sur le téléphone (data URL)
  categorie: "personnel" | "apprenant";
};

export type ResultatLocal = {
  action: "arrivee" | "depart" | "deja";
  nom: string;
  heure: string;
  jour?: string;
  categorie?: "personnel" | "apprenant";
  retard_min?: number;
  heure_prevue?: string;
  arrivee?: string;
  anticipe?: boolean;
  heure_fin?: string;
  duree_min?: number;
  type?: "arrivee" | "depart";
  hors_ligne?: boolean;
};

export type PointageLocal = {
  id: string;
  uid: string;
  jeton: string;
  moment: string;          // ISO, heure du scan sur le téléphone
  lat: number | null;
  lng: number | null;
  appareil: string;
  etat: "attente" | "envoye" | "refuse";
  devine: ResultatLocal;   // ce que le téléphone a affiché au moment du scan
  resultat?: ResultatLocal;
  erreur?: string;
};

const CLE_CARTE = "cefopexd.pointage.carte";
const CLE_FILE = "cefopexd.pointage.file";
export const EVENEMENT_FILE = "cefopexd:pointage-file";

const lire = <T,>(cle: string, defaut: T): T => {
  try {
    const v = localStorage.getItem(cle);
    return v ? (JSON.parse(v) as T) : defaut;
  } catch {
    return defaut;
  }
};
const ecrire = (cle: string, v: unknown) => {
  try {
    localStorage.setItem(cle, JSON.stringify(v));
  } catch {
    /* stockage plein ou indisponible */
  }
};

export const lireCarte = () => lire<CarteMembre | null>(CLE_CARTE, null);

/* Garde la carte (la photo est réduite et copiée sur le téléphone pour l'affichage hors ligne) */
export async function garderCarte(carte: Omit<CarteMembre, "photo"> & { photo: string | null }) {
  const ancienne = lireCarte();
  let photo = ancienne?.uid === carte.uid ? ancienne.photo : null;
  if (carte.photo && !carte.photo.startsWith("data:")) {
    try {
      const rep = await fetch(carte.photo, { mode: "cors" });
      const blob = await rep.blob();
      const img = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      const t = 240;
      c.width = t; c.height = t;
      const ctx = c.getContext("2d")!;
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, t, t);
      photo = c.toDataURL("image/jpeg", 0.82);
    } catch {
      /* photo inaccessible : initiales à la place */
    }
  } else if (carte.photo) photo = carte.photo;
  ecrire(CLE_CARTE, { ...carte, photo });
}

export const fileAttente = () => lire<PointageLocal[]>(CLE_FILE, []);
const enregistrerFile = (f: PointageLocal[]) => {
  // On garde 60 jours d'historique local au plus
  const limite = Date.now() - 60 * 86400000;
  ecrire(CLE_FILE, f.filter((p) => p.etat === "attente" || Date.parse(p.moment) > limite).slice(-300));
  window.dispatchEvent(new Event(EVENEMENT_FILE));
};

const hm = (d: Date) => d.toISOString().slice(11, 16);

/* Arrivée ou départ ? Le téléphone le devine d'après ses propres pointages du jour */
export function deviner(uid: string, moment: Date, nom: string, categorie?: "personnel" | "apprenant"): ResultatLocal {
  const jour = moment.toISOString().slice(0, 10);
  const duJour = fileAttente()
    .filter((p) => p.uid === uid && p.moment.slice(0, 10) === jour && p.etat !== "refuse")
    .sort((a, b) => a.moment.localeCompare(b.moment));
  const base = { nom, jour, categorie, hors_ligne: true };
  if (!duJour.length) return { ...base, action: "arrivee", heure: hm(moment) };
  const dernier = new Date(duJour[duJour.length - 1].moment);
  if (moment.getTime() - dernier.getTime() < 3 * 60000) {
    return { ...base, action: "deja", heure: hm(dernier), type: duJour.length > 1 ? "depart" : "arrivee" };
  }
  const premier = new Date(duJour[0].moment);
  return { ...base, action: "depart", heure: hm(moment), arrivee: hm(premier), duree_min: Math.floor((moment.getTime() - premier.getTime()) / 60000) };
}

export function ajouterPointage(p: Omit<PointageLocal, "etat">) {
  const f = fileAttente();
  f.push({ ...p, etat: "attente" });
  enregistrerFile(f);
}

/* Garde aussi la trace d'un pointage fait en ligne (pour deviner arrivée/départ hors ligne) */
export function noterPointageEnLigne(uid: string, moment: Date, r: ResultatLocal) {
  if (r.action === "deja") return;
  const f = fileAttente();
  f.push({ id: crypto.randomUUID(), uid, jeton: "", moment: moment.toISOString(), lat: null, lng: null, appareil: "", etat: "envoye", devine: r, resultat: r });
  enregistrerFile(f);
}

export const enAttente = (uid?: string) => fileAttente().filter((p) => p.etat === "attente" && (!uid || p.uid === uid));

/* Envoi des pointages en attente ; s'arrête dès que le réseau manque */
let enCours = false;
export async function synchroniser(
  uid: string,
  envoyer: (p: PointageLocal) => Promise<{ ok?: ResultatLocal; erreur?: string; attendre?: boolean }>,
): Promise<{ envoyes: number; refuses: number; restants: number }> {
  const bilan = { envoyes: 0, refuses: 0, restants: 0 };
  if (enCours || !navigator.onLine) return { ...bilan, restants: enAttente(uid).length };
  enCours = true;
  try {
    for (const p of enAttente(uid).sort((a, b) => a.moment.localeCompare(b.moment))) {
      let r: { ok?: ResultatLocal; erreur?: string; attendre?: boolean };
      try {
        r = await envoyer(p);
      } catch {
        break; // plus de réseau : on réessaiera
      }
      if (r.attendre) break; // session expirée : on réessaiera après la connexion
      const f = fileAttente();
      const i = f.findIndex((x) => x.id === p.id);
      if (i < 0) continue;
      if (r.ok) { f[i] = { ...f[i], etat: "envoye", resultat: r.ok }; bilan.envoyes++; }
      else { f[i] = { ...f[i], etat: "refuse", erreur: r.erreur ?? "Refusé." }; bilan.refuses++; }
      enregistrerFile(f);
    }
  } finally {
    enCours = false;
  }
  bilan.restants = enAttente(uid).length;
  return bilan;
}

/* Jeton lu dans le QR : lien …/pointage/scan?c=JETON ou jeton seul */
export function jetonDuQR(valeur: string) {
  try {
    return new URL(valeur).searchParams.get("c") ?? "";
  } catch {
    return valeur.trim();
  }
}
export const jetonValide = (j: string) => /^\d+\.[0-9a-f]+$/.test(j) || /^AFF\.[PA]\.\d+\.[0-9a-f]+$/.test(j);
