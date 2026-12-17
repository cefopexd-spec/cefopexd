import Link from "next/link";
import { GraduationCap, Users } from "lucide-react";
import HeureLocale from "@/components/HeureLocale";
import { STATUTS_SESSION, TYPES_SESSION } from "@/lib/roles";
import type { Cours } from "@/lib/campus";

/* Cartes partagées du Campus : cours et séances en direct */
export type SessionResume = {
  id: string; titre: string; type: string; statut: string; debut: string; duree_min: number; acces: string;
  description: string | null; animateur_id: string; filieres: { nom: string } | null; matieres: { nom: string } | null;
  animateur_nom: string | null;
};
export const SELECT_SESSION = "id, titre, type, statut, debut, duree_min, acces, description, animateur_id, filieres(nom), matieres(nom), animateur_nom";

export function CarteCours({ c, lien }: { c: Cours; lien?: string }) {
  return (
    <Link href={lien ?? `/classe/cours/${c.id}`} className="cp-carte" style={{ ["--cp" as string]: c.couleur }}>
      <span className="cp-carte-bande"><GraduationCap size={22} /></span>
      <span className="cp-carte-corps">
        <small>{c.filieres?.nom ?? "Toutes filières"}{c.matieres?.nom ? ` · ${c.matieres.nom}` : ""}</small>
        <strong>{c.titre}</strong>
        <span className="cv-card-meta"><Users size={13} /> {c.professeur_nom ?? "Professeur"}{c.niveau ? ` · ${c.niveau}` : ""}</span>
        {!c.publie && <span className="g-status is-muted">Brouillon</span>}
      </span>
    </Link>
  );
}

export function CarteSession({ s }: { s: SessionResume }) {
  const statut = STATUTS_SESSION[s.statut];
  return (
    <Link href={`/classe/${s.id}`} className={`cv-card ${s.statut === "en_direct" ? "is-live" : ""}`}>
      <div className="cv-card-top">
        <span className={`g-status ${statut?.className}`}>{s.statut === "en_direct" ? "● En direct" : statut?.label}</span>
        <small>{TYPES_SESSION[s.type]}</small>
      </div>
      <strong>{s.titre}</strong>
      <span className="cv-card-when"><HeureLocale iso={s.debut} /> · {s.duree_min} min</span>
      <span className="cv-card-meta">
        {s.filieres?.nom && <>{s.filieres.nom}{s.matieres?.nom ? ` — ${s.matieres.nom}` : ""} · </>}
        <Users size={13} /> {s.animateur_nom || "Animateur"}
      </span>
    </Link>
  );
}
