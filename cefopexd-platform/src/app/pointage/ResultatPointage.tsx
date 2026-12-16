import { AlertTriangle, CheckCircle2, Clock, LogOut } from "lucide-react";
import type { ResultatPointage } from "./actions";

/* Écran de confirmation après un pointage (téléphone et borne) */
export default function ResultatPointageCarte({ r, erreur, compact }: { r?: ResultatPointage | null; erreur?: string; compact?: boolean }) {
  if (erreur) {
    return (
      <div className={`pt-result is-error ${compact ? "is-compact" : ""}`} role="alert">
        <AlertTriangle size={compact ? 26 : 44} />
        <strong>Pointage refusé</strong>
        <p>{erreur}</p>
      </div>
    );
  }
  if (!r) return null;
  if (r.action === "deja") {
    return (
      <div className={`pt-result is-info ${compact ? "is-compact" : ""}`} role="status">
        <Clock size={compact ? 26 : 44} />
        <strong>{r.nom || "Pointage"} — déjà enregistré</strong>
        <p>{r.type === "depart" ? "Départ" : "Arrivée"} enregistré(e) à {r.heure}. Inutile de scanner à nouveau.</p>
      </div>
    );
  }
  if (r.action === "depart") {
    const h = Math.floor((r.duree_min ?? 0) / 60);
    const m = (r.duree_min ?? 0) % 60;
    return (
      <div className={`pt-result ${r.anticipe ? "is-late" : "is-ok"} ${compact ? "is-compact" : ""}`} role="status">
        <LogOut size={compact ? 26 : 44} />
        <strong>Au revoir {r.nom} — départ à {r.heure}</strong>
        <p>
          Arrivée à {r.arrivee} · présence de {h} h {String(m).padStart(2, "0")}
          {r.anticipe ? ` · départ avant l'heure de fin (${r.heure_fin})` : ""}
        </p>
      </div>
    );
  }
  const retard = (r.retard_min ?? 0) > 0;
  return (
    <div className={`pt-result ${retard ? "is-late" : "is-ok"} ${compact ? "is-compact" : ""}`} role="status">
      {retard ? <Clock size={compact ? 26 : 44} /> : <CheckCircle2 size={compact ? 26 : 44} />}
      <strong>Bienvenue {r.nom} — arrivée à {r.heure}</strong>
      <p>
        {retard
          ? `En retard de ${r.retard_min} min (heure prévue : ${r.heure_prevue}). Le retard est signalé à la direction.`
          : `À l'heure (heure prévue : ${r.heure_prevue}). Bonne journée !`}
      </p>
    </div>
  );
}
