"use client";

/* =============================================
   LECTURE AUTOMATIQUE D'UNE PIÈCE D'IDENTITÉ
   1. Si le serveur dispose d'une clé d'intelligence artificielle : lecture par Claude
      (comprend n'importe quelle carte).
   2. Sinon, lecture sur le téléphone (Tesseract) :
      - la bande MRZ (lignes « <<< » des passeports et cartes biométriques), vérifiée
        par ses chiffres de contrôle : le numéro est alors exact ;
      - à défaut, les libellés imprimés (Nom, Prénoms, N°…).
   ============================================= */
export type Lecture = {
  type?: string; numero?: string; nom?: string; prenom?: string;
  source: "ia" | "mrz" | "libelles" | "aucune";
  numeroSur: boolean; // numéro confirmé (chiffre de contrôle MRZ ou lecture IA sûre)
};

/* ---------- MRZ (norme OACI 9303) ---------- */
const VALEUR = (c: string) => (c === "<" ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
const controle = (s: string) => String([...s].reduce((t, c, i) => t + VALEUR(c) * [7, 3, 1][i % 3], 0) % 10);

// Confusions fréquentes de la reconnaissance : on essaie les variantes jusqu'à ce que le contrôle soit bon
const SOSIES: Record<string, string> = { O: "0", "0": "O", I: "1", "1": "I", S: "5", "5": "S", B: "8", "8": "B", Z: "2", "2": "Z", G: "6", "6": "G", D: "0", Q: "0" };
function numeroControle(brut: string, chiffre: string): string | null {
  const c = chiffre.replace(/O|D|Q/g, "0").replace(/I/g, "1");
  if (controle(brut) === c) return brut;
  const positions = [...brut].map((ch, i) => (SOSIES[ch] ? i : -1)).filter((i) => i >= 0).slice(0, 10);
  for (let m = 1; m < 1 << positions.length; m++) {
    const t = [...brut];
    positions.forEach((p, k) => { if (m & (1 << k)) t[p] = SOSIES[t[p]]; });
    const essai = t.join("");
    if (controle(essai) === c) return essai;
  }
  return null;
}

const nettoyerNom = (s: string) => s.replace(/<+/g, " ").replace(/[^A-ZÀ-Ü' -]/g, "").replace(/\s+/g, " ").trim();
function nomsMrz(zone: string) {
  const [nom, ...reste] = zone.split("<<");
  return { nom: nettoyerNom(nom.replace(/^[A-Z0-9<]{0,0}/, "")), prenom: nettoyerNom(reste.join(" ")) };
}
const majPremiere = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());

export function lireMrz(texte: string): Partial<Lecture> | null {
  const lignes = texte.toUpperCase().split(/\n/)
    .map((l) => l.replace(/[«»]/g, "<<").replace(/\s+/g, "").replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 26 && (l.match(/</g)?.length ?? 0) >= 2);
  if (!lignes.length) return null;

  // Passeport (TD3, 2 × 44) ou TD2 (2 × 36) : ligne des noms commençant par P / V / I…
  for (let i = 0; i < lignes.length - 1; i++) {
    const l1 = lignes[i], l2 = lignes[i + 1];
    // Ligne 1 = type, pays puis noms (pas de chiffres) ; ligne 2 = numéro + contrôle
    const nomsEnLigne1 = (l1.slice(5, 15).match(/\d/g)?.length ?? 0) < 2;
    if (/^[PVIAC][A-Z<]/.test(l1) && nomsEnLigne1 && l1.length >= 30 && /^[A-Z0-9<]{9}\d/.test(l2)) {
      const brut = l2.slice(0, 9).replace(/<+$/, "");
      const numero = numeroControle(l2.slice(0, 9), l2[9] ?? "") ?? null;
      const noms = nomsMrz(l1.slice(5));
      return { type: l1.startsWith("P") ? "passeport" : "sejour", numero: (numero ?? brut).replace(/<+$/, ""), numeroSur: !!numero, nom: noms.nom, prenom: majPremiere(noms.prenom), source: "mrz" };
    }
  }
  // Carte biométrique (TD1, 3 × 30)
  for (let i = 0; i < lignes.length; i++) {
    const l1 = lignes[i];
    if (/^[IAC][A-Z<]/.test(l1) && l1.length >= 26) {
      let numero = numeroControle(l1.slice(5, 14), l1[14] ?? "");
      // Numéro long : il se prolonge dans la zone facultative (le 15ᵉ caractère vaut « < »)
      if (!numero && l1[14] === "<") {
        const suite = l1.slice(15).split("<")[0];
        const long = l1.slice(5, 14) + suite.slice(0, -1);
        numero = numeroControle(long, suite.slice(-1));
      }
      const ligneNoms = lignes.slice(i + 1).find((l) => /^[A-Z]+<</.test(l) || l.includes("<<"));
      const noms = ligneNoms && !/^\d/.test(ligneNoms) ? nomsMrz(ligneNoms) : { nom: "", prenom: "" };
      // La 3ᵉ ligne est la seule qui commence par des lettres après la 2ᵉ (dates)
      const l3 = lignes[i + 2] && /^[A-Z]/.test(lignes[i + 2]) ? nomsMrz(lignes[i + 2]) : noms;
      return {
        type: "cni", numero: (numero ?? l1.slice(5, 14)).replace(/<+$/, ""), numeroSur: !!numero,
        nom: l3.nom || noms.nom, prenom: majPremiere(l3.prenom || noms.prenom), source: "mrz",
      };
    }
  }
  return null;
}

/* ---------- Libellés imprimés ---------- */
const TYPES: [RegExp, string][] = [
  [/PASSEPORT|PASSPORT/, "passeport"],
  [/PERMIS\s+DE\s+CONDUIRE|DRIVING\s+LICEN/, "permis"],
  [/[EÉ]LECTEUR|ELECTORALE|VOTER/, "electeur"],
  [/S[EÉ]JOUR|CONSULAIRE|RESIDEN/, "sejour"],
  [/[EÉ]TUDIANT|[EÉ]L[EÈ]VE|SCOLAIRE|UNIVERSIT|STUDENT/, "scolaire"],
  [/PROFESSIONNELLE|SERVICE|EMPLOY|AGENT/, "professionnelle"],
  [/IDENTIT[EÉ]|IDENTITY|CNI\b|NATIONAL\s+ID/, "cni"],
];
export const typeDepuisTexte = (t: string) => TYPES.find(([r]) => r.test(t.toUpperCase()))?.[1];

function valeurApres(lignes: string[], label: RegExp, exclure?: RegExp) {
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    const m = l.match(label);
    if (!m || (exclure && exclure.test(l.slice(0, (m.index ?? 0) + m[0].length)))) continue;
    let v = l.slice((m.index ?? 0) + m[0].length).replace(/^[\s:.\-/|]+/, "").replace(/^(\/\s*)?(SURNAME|GIVEN\s*NAMES?|NAME)\b[\s:./]*/i, "").trim();
    if (v.length < 2 && lignes[i + 1]) v = lignes[i + 1].trim();
    v = v.replace(/[^A-Za-zÀ-ÿ' -]/g, " ").replace(/\s+/g, " ").trim();
    if (v.length >= 2) return v;
  }
  return undefined;
}

export function lireLibelles(texte: string): Partial<Lecture> {
  const lignes = texte.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const nom = valeurApres(lignes, /\b(NOM\s+DE\s+FAMILLE|NOM|SURNAME)\b/i, /PR[EÉ]NOM/i);
  const prenom = valeurApres(lignes, /\b(PR[EÉ]NOMS?|GIVEN\s*NAMES?|FIRST\s*NAMES?)\b/i);
  let numero: string | undefined;
  const m = texte.match(/(?:N[°ºo*]|NUM[EÉ]RO|NO\.?|ID\s*NO|DOC(?:UMENT)?\s*NO)\s*(?:DE\s+)?(?:LA\s+|DU\s+)?(?:CARTE|CNI|PERMIS|PI[EÈ]CE|DOCUMENT|PASSEPORT)?\s*[:.]?\s*([A-Z0-9][A-Z0-9 \-/]{4,24})/i);
  if (m) numero = m[1].replace(/[\s\-/]+/g, "").toUpperCase();
  if (!numero || !/\d{3,}/.test(numero)) {
    // Repli : la plus longue suite de chiffres (et lettres) qui n'est pas une date
    const candidats = (texte.toUpperCase().match(/\b[A-Z]{0,3}\d[\dA-Z]{5,17}\b/g) ?? [])
      .filter((c) => !/^\d{2}[./-]?\d{2}[./-]?\d{2,4}$/.test(c) && (c.match(/\d/g)?.length ?? 0) >= 5);
    numero = candidats.sort((a, b) => b.length - a.length)[0];
  }
  return {
    nom: nom?.toUpperCase(), prenom: prenom ? majPremiere(prenom) : undefined, numero,
    type: typeDepuisTexte(texte), numeroSur: false, source: nom || numero ? "libelles" : "aucune",
  };
}

/* ---------- Lecture sur le téléphone ---------- */
type Travailleur = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;
let travailleur: Promise<Travailleur> | null = null;
function moteur(onProgres?: (p: number) => void) {
  if (!travailleur) {
    travailleur = import("tesseract.js").then(({ createWorker }) =>
      createWorker("fra", 1, { logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") onProgres?.(m.progress); } }));
  }
  return travailleur;
}
/* Préchargement discret dès l'ouverture de l'étape « pièce » */
export const prechargerLecture = () => { void moteur().catch(() => { travailleur = null; }); };

async function texteImage(img: Blob, mrz = false) {
  const w = await moteur();
  await w.setParameters(mrz
    ? { tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<" }
    : { tessedit_char_whitelist: "" });
  const { data } = await w.recognize(img);
  return data.text ?? "";
}

async function parIA(recto: Blob, verso: Blob, code: string): Promise<Lecture | null> {
  const fd = new FormData();
  fd.append("recto", recto); fd.append("verso", verso); fd.append("code", code);
  try {
    const r = await fetch("/api/visiteurs/lecture", { method: "POST", body: fd });
    if (!r.ok) return null;
    const j = (await r.json()) as Partial<Lecture>;
    return { ...j, source: "ia", numeroSur: !!j.numeroSur } as Lecture;
  } catch { return null; }
}

/* Lecture complète : recto + verso, la meilleure source l'emporte champ par champ */
export async function lirePiece(recto: Blob, verso: Blob, code: string, onEtat?: (t: string) => void): Promise<Lecture> {
  onEtat?.("Lecture de votre pièce…");
  const ia = await parIA(recto, verso, code);
  if (ia && (ia.numero || ia.nom)) return ia;

  onEtat?.("Lecture de la bande codée…");
  const mrzTextes = await Promise.all([texteImage(verso, true), texteImage(recto, true)].map((p) => p.catch(() => "")));
  const mrz = lireMrz(mrzTextes[0]) ?? lireMrz(mrzTextes[1]);
  onEtat?.("Lecture des informations imprimées…");
  const textes = await Promise.all([texteImage(recto), texteImage(verso)].map((p) => p.catch(() => "")));
  const lib = lireLibelles(`${textes[0]}\n${textes[1]}`);
  // Le type lu en clair (ex. « PERMIS DE CONDUIRE ») prime sur la déduction de la MRZ
  const type = typeDepuisTexte(textes[0]) ?? mrz?.type ?? lib.type;
  return {
    type,
    numero: mrz?.numeroSur ? mrz.numero : lib.numero ?? mrz?.numero,
    numeroSur: !!mrz?.numeroSur,
    nom: mrz?.nom || lib.nom,
    prenom: mrz?.prenom || lib.prenom,
    source: mrz ? "mrz" : lib.source ?? "aucune",
  };
}
