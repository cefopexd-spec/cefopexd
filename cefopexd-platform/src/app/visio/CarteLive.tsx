import Link from "next/link";
import { lienCarte } from "@/lib/carte";
import { CalendarClock, MapPin, Radio, Repeat, Users } from "lucide-react";
import HeureLocale from "@/components/HeureLocale";
import { TYPES_SESSION } from "@/lib/roles";
import { estRepetee, occurrence, texteDuree } from "@/lib/recurrence";

export type SessionLive = {
  id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; acces: string; code: string | null;
  animateur_id: string; animateur_nom: string | null; filieres: { nom: string } | null;
  theme?: string | null; lieu?: string | null; jours_semaine?: number[] | null; repetition_fin?: string | null;
};
export const SELECT_LIVE = "id, titre, type, statut, debut, duree_min, acces, code, animateur_id, animateur_nom, theme, lieu, jours_semaine, repetition_fin, filieres(nom)";

/* Filtre Supabase : sessions récentes ou liens répétés encore valables */
export const filtreAVenir = (heures = 12) =>
  `debut.gte.${new Date(instant() - heures * 3600000).toISOString()},repetition_fin.gte.${new Date(instant()).toISOString().slice(0, 10)}`;

/* Sessions à venir ou en cours, datées de leur prochaine séance, dans l'ordre */
export function aVenir(liste: SessionLive[]) {
  const t = instant();
  return liste
    .map((s) => {
      if (s.statut === "en_direct") return s;
      const o = occurrence(s, t);
      return o ? { ...s, debut: new Date(o.debut).toISOString() } : null;
    })
    .filter((s): s is SessionLive => !!s)
    .sort((a, b) => (a.statut === "en_direct" ? -1 : 0) - (b.statut === "en_direct" ? -1 : 0) || a.debut.localeCompare(b.debut));
}

export const TONS: Record<string, string> = { cours: "is-vert", reunion: "is-bleu", evenement: "is-orange", direct: "is-rouge" };

/* Carte d'une session CeFoPExD Visio */
export default function CarteLive({ s }: { s: SessionLive }) {
  const direct = s.statut === "en_direct";
  return (
    <article className={`lv-carte ${TONS[s.type] ?? ""} ${direct ? "is-live" : ""}`}>
      <div className="lv-carte-haut">
        <span className="lv-type">{TYPES_SESSION[s.type] ?? s.type}</span>
        {direct ? <span className="lv-direct"><Radio size={13} /> En direct</span> : <span className="lv-quand"><CalendarClock size={13} /> <HeureLocale iso={s.debut} format="heure" /></span>}
      </div>
      <Link href={`/classe/${s.id}`} className="lv-carte-titre">{s.titre}</Link>
      {s.theme && <p className="lv-carte-theme">{s.theme}</p>}
      <p className="lv-carte-meta">
        <span><HeureLocale iso={s.debut} format="jour" /> · {texteDuree(s.duree_min)}{estRepetee(s) && <> · <Repeat size={12} /> répétée</>}</span>
        {s.lieu && (lienCarte(s.lieu)
          ? <a href={lienCarte(s.lieu)!} target="_blank" rel="noreferrer" className="lv-carte-lieu"><MapPin size={13} /> {s.lieu}</a>
          : <span><MapPin size={13} /> {s.lieu}</span>)}
        <span><Users size={13} /> {s.animateur_nom || "Animateur"}{s.filieres?.nom ? ` · ${s.filieres.nom}` : ""}</span>
      </p>
      <div className="lv-carte-bas">
        {s.code && <code className="lv-code">{s.code}</code>}
        <Link href={`/classe/${s.id}/salle`} className={`lv-entrer ${direct ? "is-live" : ""}`}>{direct ? "Rejoindre" : "Entrer"}</Link>
      </div>
    </article>
  );
}

/* Horloge du serveur (au moment de la requête) */
export const instant = () => Date.now();
export const ilYaHeures = (h: number) => new Date(instant() - h * 3600000).toISOString();
