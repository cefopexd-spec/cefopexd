"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Presentation, FileText, FileVideo, Image as ImageIcon, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { envoyerFichier } from "@/lib/envoi-fichier";
import { lienFichierServeur } from "@/lib/lien-fichier";
import { tailleLisible } from "@/lib/fichiers";
import { enregistrerSupport } from "@/app/classe/actions";
import { useSalle } from "./contexte";

type Support = { id: string; nom: string; cle: string; stockage: string; taille: number | null; type_mime: string | null; created_at: string };

const icone = (mime: string | null) =>
  mime?.startsWith("video/") ? <FileVideo size={18} /> : mime?.startsWith("image/") ? <ImageIcon size={18} /> : <FileText size={18} />;

/* =============================================
   DOCUMENTS DE LA SESSION : l'animateur dépose cours, vidéos, PDF, diaporamas ;
   les participants les ouvrent ou les téléchargent pendant la session.
   ============================================= */
export default function PanneauDocuments({ membre, version }: { membre: boolean; version: number }) {
  const c = useSalle();
  const [liste, setListe] = useState<Support[] | null>(null);
  const [progres, setProgres] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const charger = useCallback(async () => {
    if (!membre) { setListe([]); return; }
    const { data } = await createClient().from("session_supports")
      .select("id, nom, cle, stockage, taille, type_mime, created_at").eq("session_id", c.session).order("created_at", { ascending: false });
    setListe((data ?? []) as Support[]);
  }, [c.session, membre]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger(); }, [charger, version]);

  const deposer = async (fichiers: FileList | null) => {
    if (!fichiers?.length) return;
    setErreur("");
    try {
      for (const f of Array.from(fichiers)) {
        setProgres(0);
        const r = await enregistrerSupport(c.session, await envoyerFichier(f, "session", c.session, setProgres));
        if (r.erreur) throw new Error(r.erreur);
      }
      await charger();
      await c.envoyer({ t: "documents" });
      c.notifier("Document partagé avec la salle.");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setProgres(null);
      if (input.current) input.current.value = "";
    }
  };

  // Présenter à tous : images et PDF de la session s'affichent en grand
  const [ouverture, setOuverture] = useState<string | null>(null);
  const presentable = (s: Support) => /^image\//.test(s.type_mime ?? "") || s.type_mime === "application/pdf" || /\.(pdf|png|jpe?g|webp|gif|txt)$/i.test(s.nom);
  const presenter = async (s: Support) => {
    setOuverture(s.id);
    try {
      const r = await fetch(lienFichierServeur(s.cle, s.stockage, s.nom));
      if (!r.ok) throw new Error();
      await c.presenterFichier(await r.blob(), s.nom);
    } catch {
      c.notifier("Ce document ne peut pas être ouvert ici : téléchargez-le, puis « Plus → Présenter une image ou un PDF ».");
    } finally {
      setOuverture(null);
    }
  };

  const retirer = async (s: Support) => {
    if (!window.confirm(`Retirer « ${s.nom} » ?`)) return;
    await createClient().from("session_supports").delete().eq("id", s.id);
    await charger();
    await c.envoyer({ t: "documents" });
  };

  if (!membre) {
    return <p className="vz-empty">Les documents de la session sont réservés aux membres connectés du CeFoPExD.</p>;
  }

  return (
    <div className="lv-docs">
      {c.animateur && (
        <div className="lv-docs-depot">
          <input ref={input} type="file" multiple hidden onChange={(e) => deposer(e.target.files)} />
          <button type="button" className="lv-btn-panneau" onClick={() => input.current?.click()} disabled={progres !== null}>
            {progres !== null ? <><Loader2 size={15} className="spin" /> Envoi… {progres}%</> : <><Upload size={15} /> Déposer des documents ou des vidéos</>}
          </button>
          <small>PDF, Word, diaporamas, images, vidéos de cours… Les participants les reçoivent tout de suite.</small>
          {erreur && <p className="form-error" role="alert">{erreur}</p>}
        </div>
      )}
      <div className="lv-docs-tete">
        <strong>{liste?.length ?? 0} document(s)</strong>
        <button type="button" onClick={charger} aria-label="Actualiser"><RefreshCw size={14} /></button>
      </div>
      {liste === null ? <p className="vz-empty"><Loader2 size={16} className="spin" /></p>
        : liste.length === 0 ? <p className="vz-empty">Aucun document pour le moment.</p>
        : (
          <ul className="lv-docs-liste">
            {liste.map((s) => (
              <li key={s.id}>
                {icone(s.type_mime)}
                <div><span>{s.nom}</span><small>{tailleLisible(s.taille)}</small></div>
                {c.peutPresenter && presentable(s)
                  ? <button type="button" onClick={() => presenter(s)} disabled={ouverture !== null} aria-label="Présenter à tous" title="Présenter à tous (en grand)">{ouverture === s.id ? <Loader2 size={15} className="spin" /> : <Presentation size={15} />}</button>
                  : <span />}
                <a href={lienFichierServeur(s.cle, s.stockage, s.nom)} target="_blank" rel="noreferrer" aria-label="Ouvrir"><ExternalLink size={15} /></a>
                <a href={lienFichierServeur(s.cle, s.stockage, s.nom, true)} aria-label="Télécharger"><Download size={15} /></a>
                {c.animateur && <button type="button" onClick={() => retirer(s)} aria-label="Retirer"><Trash2 size={15} /></button>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
