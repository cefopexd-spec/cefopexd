"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Share2, Upload } from "lucide-react";
import { envoyerFichier } from "@/lib/envoi-fichier";
import { enregistrerSupport } from "../actions";

/* Copier / partager le lien de la session (CeFoPExD Chat, e-mail, SMS…) */
export function PartagerLien({ chemin, titre }: { chemin: string; titre: string }) {
  const [copie, setCopie] = useState(false);
  const url = () => `${window.location.origin}${chemin}`;
  const copier = async () => {
    await navigator.clipboard?.writeText(url()).catch(() => {});
    setCopie(true);
    window.setTimeout(() => setCopie(false), 2000);
  };
  const partager = () => {
    if (navigator.share) navigator.share({ title: titre, text: `Rejoignez « ${titre} » sur CeFoPExD Live, la visioconférence du CeFoPExD`, url: url() }).catch(() => {});
    else copier();
  };
  return (
    <div className="cv-share">
      <button type="button" className="btn-hero-ghost btn-sm" onClick={copier}>{copie ? <Check size={15} /> : <Copy size={15} />} {copie ? "Lien copié" : "Copier le lien"}</button>
      <button type="button" className="btn-hero-ghost btn-sm" onClick={partager}><Share2 size={15} /> Partager</button>
    </div>
  );
}

/* Dépôt de supports de cours par l'animateur */
export function DeposerSupport({ session }: { session: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progres, setProgres] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  const envoyer = async (liste: FileList | null) => {
    if (!liste?.length) return;
    setErreur("");
    try {
      for (const f of Array.from(liste)) {
        setProgres(0);
        const fichier = await envoyerFichier(f, "session", session, setProgres);
        const r = await enregistrerSupport(session, fichier);
        if (r.erreur) throw new Error(r.erreur);
      }
      router.refresh();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setProgres(null);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="cv-upload">
      <input ref={input} type="file" multiple hidden onChange={(e) => envoyer(e.target.files)} />
      <button type="button" className="btn-hero-primary btn-sm" onClick={() => input.current?.click()} disabled={progres !== null}>
        {progres !== null ? <><Loader2 size={15} className="spin" /> Envoi… {progres}%</> : <><Upload size={15} /> Ajouter des supports (PDF, diaporamas, vidéos…)</>}
      </button>
      {erreur && <p className="form-error" role="alert">{erreur}</p>}
    </div>
  );
}
