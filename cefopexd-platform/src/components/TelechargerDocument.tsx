"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { exporterDocuments, type FormatPapier, type TypeFichier } from "@/lib/exportDocument";

/* =============================================
   TÉLÉCHARGER LE DOCUMENT : format A4 ou A3, fichier PDF, JPEG ou PNG.
   « cible » désigne les feuilles de la page (une feuille = une page du PDF ou une image).
   « verso » : feuilles du verso, intercalées après chaque recto (impression recto-verso).
   Sur ordinateur (Chrome, Edge), on choisit le dossier où l'enregistrer.
   ============================================= */
export default function TelechargerDocument({ cible, verso, nom, titre = "Télécharger" }: {
  cible: string; verso?: string; nom: string; titre?: string;
}) {
  const [format, setFormat] = useState<FormatPapier>("A4");
  const [type, setType] = useState<TypeFichier>("pdf");
  const [faces, setFaces] = useState<"recto" | "verso" | "les-deux">(verso ? "les-deux" : "recto");
  const [etat, setEtat] = useState<"" | "travail" | "ok" | "erreur">("");
  const [message, setMessage] = useState("");

  const lancer = async () => {
    setEtat("travail"); setMessage("");
    try {
      const rectos = [...document.querySelectorAll<HTMLElement>(cible)];
      const versos = verso ? [...document.querySelectorAll<HTMLElement>(verso)] : [];
      const elements = faces === "recto" ? rectos
        : faces === "verso" ? versos
          : rectos.flatMap((r, i) => (versos[i] ? [r, versos[i]] : [r]));
      const suffixe = verso ? (faces === "les-deux" ? "-recto-verso" : `-${faces}`) : "";
      const r = await exporterDocuments(elements, { nom: `${nom}${suffixe}`, format, type });
      if (r === "annule") { setEtat(""); return; }
      setEtat("ok");
      setMessage(r === "dossier" ? "Enregistré dans le dossier choisi." : "Enregistré dans le dossier Téléchargements.");
    } catch (e) {
      setEtat("erreur");
      setMessage((e as Error).message || "Téléchargement impossible.");
    }
  };

  return (
    <div className="dl-doc no-print" role="group" aria-label="Télécharger le document">
      <div className="dl-doc-choix" role="radiogroup" aria-label="Format du papier">
        {(["A4", "A3"] as const).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={format === f} className={format === f ? "is-on" : ""} onClick={() => setFormat(f)}>{f}</button>
        ))}
      </div>
      <div className="dl-doc-choix" role="radiogroup" aria-label="Type de fichier">
        {(["pdf", "jpeg", "png"] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={type === t} className={type === t ? "is-on" : ""} onClick={() => setType(t)}>{t.toUpperCase()}</button>
        ))}
      </div>
      {verso && (
        <div className="dl-doc-choix" role="radiogroup" aria-label="Faces">
          {([["les-deux", "Recto-verso"], ["recto", "Recto"], ["verso", "Verso"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={faces === v} className={faces === v ? "is-on" : ""} onClick={() => setFaces(v)}>{l}</button>
          ))}
        </div>
      )}
      <button type="button" className="btn-hero-primary btn-sm" onClick={lancer} disabled={etat === "travail"}>
        {etat === "travail" ? <Loader2 size={15} className="spin" /> : <Download size={15} />} {etat === "travail" ? "Préparation…" : titre}
      </button>
      {message && <span className={`dl-doc-msg ${etat === "erreur" ? "is-ko" : ""}`} role="status">{message}</span>}
    </div>
  );
}
