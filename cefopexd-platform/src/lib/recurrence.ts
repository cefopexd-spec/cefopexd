/* =============================================
   CeFoPExD Visio — RÉPÉTITION D'UN MÊME LIEN
   Une session peut se répéter certains jours de la semaine (1 = lundi … 7 = dimanche)
   jusqu'à une date de fin, toujours à la même heure et pour la même durée.
   Heure de Lomé = UTC toute l'année : les calculs se font en UTC.
   ============================================= */
export type Repetable = { debut: string; duree_min: number; jours_semaine?: number[] | null; repetition_fin?: string | null };

export const JOURS = [
  { n: 1, court: "Lun", long: "lundi" }, { n: 2, court: "Mar", long: "mardi" }, { n: 3, court: "Mer", long: "mercredi" },
  { n: 4, court: "Jeu", long: "jeudi" }, { n: 5, court: "Ven", long: "vendredi" }, { n: 6, court: "Sam", long: "samedi" },
  { n: 7, court: "Dim", long: "dimanche" },
];

const JOUR_MS = 24 * 3600 * 1000;
const isoJour = (d: Date) => ((d.getUTCDay() + 6) % 7) + 1;

export const estRepetee = (s: Repetable) => (s.jours_semaine?.length ?? 0) > 0 && !!s.repetition_fin;

/* Occurrence en cours ou prochaine occurrence (null si toutes sont passées) */
export function occurrence(s: Repetable, maintenant = Date.now()): { debut: number; fin: number } | null {
  const debut = new Date(s.debut).getTime();
  const duree = s.duree_min * 60000;
  if (!estRepetee(s)) return debut + duree > maintenant ? { debut, fin: debut + duree } : null;
  const jours = new Set(s.jours_semaine);
  const heure = debut % JOUR_MS;
  const fin = new Date(`${s.repetition_fin}T23:59:59Z`).getTime();
  // On part de la veille (une session de nuit peut déborder sur le lendemain)
  let jour = Math.max(Math.floor(debut / JOUR_MS), Math.floor(maintenant / JOUR_MS) - 1) * JOUR_MS;
  for (let i = 0; i < 400 && jour <= fin; i++, jour += JOUR_MS) {
    const d = jour + heure;
    if (d < debut || !jours.has(isoJour(new Date(jour)))) continue;
    if (d + duree > maintenant) return { debut: d, fin: d + duree };
  }
  return null;
}

/* Texte lisible : « chaque lundi, mercredi et vendredi jusqu'au 30 janvier 2027 » */
export function texteRepetition(s: Repetable) {
  if (!estRepetee(s)) return "";
  const noms = JOURS.filter((j) => s.jours_semaine!.includes(j.n)).map((j) => j.long);
  const liste = noms.length === 7 ? "tous les jours" : `chaque ${noms.length > 1 ? `${noms.slice(0, -1).join(", ")} et ${noms.at(-1)}` : noms[0]}`;
  const fin = new Date(`${s.repetition_fin}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `${liste} jusqu'au ${fin}`;
}

export const texteDuree = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}` : `${min} min`;

export const DUREES = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720, 900, 1080, 1200, 1440];
