"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Send, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { idAppareil } from "@/lib/mesure";

/* Formulaire d'avis : note en étoiles, sujet, commentaire */
export default function FormAvis() {
  const router = useRouter();
  const [note, setNote] = useState(0);
  const [survol, setSurvol] = useState(0);
  const [etat, setEtat] = useState<"saisie" | "envoi" | "merci">("saisie");
  const [erreur, setErreur] = useState("");

  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!note) { setErreur("Choisissez une note de 1 à 5 étoiles."); return; }
    setEtat("envoi");
    setErreur("");
    const { error } = await createClient().rpc("donner_avis", {
      p_nom: String(fd.get("nom") ?? ""), p_qualite: String(fd.get("qualite") ?? ""), p_cible: String(fd.get("cible") ?? "site"),
      p_note: note, p_commentaire: String(fd.get("commentaire") ?? ""), p_visiteur: idAppareil() || null,
    });
    if (error) { setErreur(error.message); setEtat("saisie"); return; }
    setEtat("merci");
    router.refresh();
  };

  if (etat === "merci") {
    return <div className="av-merci" role="status"><CheckCircle2 size={28} /><strong>Merci pour votre avis !</strong><p>Il est publié et transmis à la direction du centre.</p></div>;
  }

  return (
    <form className="av-form" onSubmit={envoyer}>
      <h2>Donner mon avis</h2>
      <div className="av-choix-etoiles" role="radiogroup" aria-label="Note" onMouseLeave={() => setSurvol(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={note === n} aria-label={`${n} étoile${n > 1 ? "s" : ""}`}
            className={(survol || note) >= n ? "is-on" : ""} onMouseEnter={() => setSurvol(n)} onClick={() => setNote(n)}>
            <Star size={26} />
          </button>
        ))}
      </div>
      <label><span>Votre nom *</span><input name="nom" required minLength={2} maxLength={80} autoComplete="name" /></label>
      <label><span>Vous êtes</span>
        <select name="qualite" defaultValue="">
          <option value="">—</option><option>Apprenant(e)</option><option>Ancien(ne) apprenant(e)</option><option>Parent</option>
          <option>Membre du personnel</option><option>Entreprise partenaire</option><option>Visiteur</option>
        </select>
      </label>
      <label><span>Votre avis porte sur</span>
        <select name="cible" defaultValue="centre">
          <option value="centre">Le centre</option><option value="formation">Une formation</option><option value="site">Le site</option>
          <option value="application">L&#39;application CeFoPExD</option><option value="cefopexd-live">CeFoPExD Visio</option>
        </select>
      </label>
      <label><span>Commentaire</span><textarea name="commentaire" rows={4} maxLength={2000} placeholder="Votre expérience, vos suggestions…" /></label>
      {erreur && <p className="form-error" role="alert">{erreur}</p>}
      <button type="submit" className="btn-hero-red" disabled={etat === "envoi"}>
        {etat === "envoi" ? <Loader2 size={16} className="spin" /> : <Send size={16} />} Publier mon avis
      </button>
    </form>
  );
}
