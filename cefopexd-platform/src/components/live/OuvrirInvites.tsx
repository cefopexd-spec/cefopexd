"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe2, Loader2 } from "lucide-react";
import { ouvrirAuxInvites } from "@/app/visio/actions";

/* Bouton de l'organisateur : la réunion devient accessible à toute personne ayant le lien */
export default function OuvrirInvites({ id, compact = false, surOk }: { id: string; compact?: boolean; surOk?: (texte: string) => void }) {
  const [attente, setAttente] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; erreur?: string }>({});
  const [enCours, demarrer] = useTransition();
  const router = useRouter();
  const ouvrir = () => demarrer(async () => {
    const r = await ouvrirAuxInvites(id, attente);
    setMessage(r);
    if (r.ok) { surOk?.(r.ok); router.refresh(); }
  });
  return (
    <div className={`lv-ouvrir-invites ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <p><b>Les invités sans compte ne peuvent pas entrer.</b> Pour une conférence ouverte au public, ouvrez la réunion à toute personne ayant le lien : chacun entre avec son nom.</p>
      )}
      <label className="g-check"><input type="checkbox" checked={attente} onChange={(e) => setAttente(e.target.checked)} /> Salle d&#39;attente (j&#39;admets chaque invité)</label>
      <button type="button" className="lv-btn-principal" onClick={ouvrir} disabled={enCours}>
        {enCours ? <Loader2 size={16} className="spin" /> : <Globe2 size={16} />} Ouvrir aux invités sans compte
      </button>
      {message.erreur && <p className="form-error" role="alert">{message.erreur}</p>}
      {message.ok && !surOk && <p className="form-ok" role="status">{message.ok}</p>}
    </div>
  );
}
