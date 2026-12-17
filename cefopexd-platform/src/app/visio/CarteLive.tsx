import Link from "next/link";
import { CalendarClock, Radio, Users } from "lucide-react";
import HeureLocale from "@/components/HeureLocale";
import { TYPES_SESSION } from "@/lib/roles";

export type SessionLive = {
  id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; acces: string; code: string | null;
  animateur_id: string; animateur_nom: string | null; filieres: { nom: string } | null;
};
export const SELECT_LIVE = "id, titre, type, statut, debut, duree_min, acces, code, animateur_id, animateur_nom, filieres(nom)";

export const TONS: Record<string, string> = { cours: "is-vert", reunion: "is-bleu", evenement: "is-orange", direct: "is-rouge" };

/* Carte d'une session CeFoPExD Live */
export default function CarteLive({ s }: { s: SessionLive }) {
  const direct = s.statut === "en_direct";
  return (
    <article className={`lv-carte ${TONS[s.type] ?? ""} ${direct ? "is-live" : ""}`}>
      <div className="lv-carte-haut">
        <span className="lv-type">{TYPES_SESSION[s.type] ?? s.type}</span>
        {direct ? <span className="lv-direct"><Radio size={13} /> En direct</span> : <span className="lv-quand"><CalendarClock size={13} /> <HeureLocale iso={s.debut} format="heure" /></span>}
      </div>
      <Link href={`/classe/${s.id}`} className="lv-carte-titre">{s.titre}</Link>
      <p className="lv-carte-meta">
        <span><HeureLocale iso={s.debut} format="jour" /> · {s.duree_min} min</span>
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
