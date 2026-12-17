"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { envoyerFichier, tailleFichier } from "@/lib/envoi-fichier";

/* Envoi d'une œuvre (vidéo ou image) depuis l'ordinateur ou le téléphone */
export default function FormOeuvre({ nom, filieres }: { nom: string; filieres: string[] }) {
  const router = useRouter();
  const [fichier, setFichier] = useState<File | null>(null);
  const [progres, setProgres] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  const [fini, setFini] = useState(false);

  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!fichier) { setErreur("Choisissez une vidéo ou une image."); return; }
    if (!/^(video|image)\//.test(fichier.type)) { setErreur("Seules les vidéos et les images sont acceptées."); return; }
    setErreur("");
    try {
      setProgres(0);
      const f = await envoyerFichier(fichier, "tv", "oeuvre", setProgres);
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("tv_contenus").insert({
        titre: String(fd.get("titre") ?? "").trim(),
        description: String(fd.get("description") ?? "").trim() || null,
        type: fichier.type.startsWith("video/") ? "video" : "image",
        categorie: "etudiant",
        statut: "en_attente",
        filiere: String(fd.get("filiere") ?? "") || null,
        auteur_id: user?.id,
        auteur_nom: String(fd.get("auteur") ?? nom).trim() || nom,
        fichier_cle: f.cle, fichier_stockage: f.stockage, fichier_nom: f.nom, fichier_mime: f.mime,
      });
      if (error) throw new Error(error.message);
      setFini(true);
      router.refresh();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setProgres(null);
    }
  };

  if (fini) return <div className="av-merci" role="status"><CheckCircle2 size={28} /><strong>Merci, votre œuvre est envoyée !</strong><p>Le centre la vérifie : vous recevrez une notification dès qu&#39;elle sera publiée.</p></div>;

  return (
    <form className="g-form tv-form" onSubmit={envoyer}>
      <label className="field"><span>Titre de l&#39;œuvre *</span><input name="titre" required minLength={2} maxLength={160} placeholder="Ex. : Mon premier site web, Installation solaire de l'atelier…" /></label>
      <label className="field"><span>Présentation</span><textarea name="description" rows={3} maxLength={1500} placeholder="Ce que vous avez réalisé, avec quels outils, ce que vous avez appris…" /></label>
      <div className="form-grid">
        <label className="field"><span>Nom affiché</span><input name="auteur" defaultValue={nom} maxLength={80} /></label>
        <label className="field"><span>Filière</span>
          <select name="filiere" defaultValue=""><option value="">—</option>{filieres.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
      </div>
      <label className="tv-depot">
        <input type="file" accept="video/*,image/*" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
        <Upload size={22} />
        <span>{fichier ? `${fichier.name} · ${tailleFichier(fichier.size)}` : "Choisir une vidéo ou une image (ordinateur ou téléphone)"}</span>
      </label>
      {progres !== null && <div className="tv-progres"><i style={{ width: `${progres}%` }} /><span>{progres} %</span></div>}
      {erreur && <p className="form-error" role="alert">{erreur}</p>}
      <button type="submit" className="btn-hero-red" disabled={progres !== null}>{progres !== null ? <Loader2 size={16} className="spin" /> : <Upload size={16} />} Envoyer au centre</button>
    </form>
  );
}
