"use client";

import { useRef, useState } from "react";
import { Loader2, Music, Phone, Play, Square, Type, Upload, Wand2 } from "lucide-react";
import { envoyerFichier } from "@/lib/envoi-fichier";
import {
  MODELES_VIDEO, STYLES_MUSIQUE, THEMES_VIDEO, lienMediaTV,
  type ContactsVideo, type ModeleVideo, type MusiqueVideo, type Scene, type StyleMusique, type ThemeVideo,
} from "@/lib/tv";
import { Musique } from "@/components/tv/musique";

export type ReglagesHabillage = { modele: ModeleVideo; theme: ThemeVideo; musique: MusiqueVideo; contacts: ContactsVideo; defilant: string };

/* Modèles prêts à l'emploi : scènes et habillage pré-remplis, à adapter */
const IMG = (n: string) => `/images/${n}.jpg`;
export const MODELES_PRETS: { cle: string; nom: string; icone: string; reglages: Partial<ReglagesHabillage>; scenes: Scene[] }[] = [
  {
    cle: "inscriptions", nom: "Inscriptions ouvertes", icone: "🎓",
    reglages: { modele: "affiche", theme: "cefopexd", musique: { type: "auto", style: "dynamique", volume: 50 } },
    scenes: [
      { titre: "Inscriptions ouvertes", texte: "Rentrée 2027 · Formations professionnelles d'excellence", duree: 6, image: IMG("campus-cefopexd"), couleur: "#D01B00", animation: "zoom", icone: "📢" },
      { titre: "5 filières d'avenir", texte: "Informatique · Mécatronique · Agro-alimentaire · Énergie renouvelable · Allemand", duree: 7, image: IMG("eleves-cefopexd"), couleur: "#0B22D6", animation: "glisse", icone: "🎓" },
      { titre: "Places limitées", texte: "Inscrivez-vous au centre ou sur www.cefopexd.com", duree: 6, image: IMG("batiment-cefopexd"), couleur: "#138800", animation: "zoom", icone: "✅" },
    ],
  },
  {
    cle: "evenement", nom: "Événement", icone: "🎉",
    reglages: { modele: "centre", theme: "festif", musique: { type: "auto", style: "festif", volume: 50 } },
    scenes: [
      { titre: "Journée portes ouvertes", texte: "Venez découvrir le centre, les ateliers et les formateurs", duree: 6, image: IMG("campus-cefopexd"), couleur: "#E08F00", animation: "zoom", icone: "🎉" },
      { titre: "Quand et où ?", texte: "Samedi … à partir de 9 h · Dévikinmé, Lomé", duree: 6, image: IMG("batiment-cefopexd"), couleur: "#D01B00", animation: "fixe", icone: "📅" },
      { titre: "Entrée libre", texte: "Parents, élèves et visiteurs : vous êtes les bienvenus", duree: 6, image: IMG("eleves-cefopexd"), couleur: "#138800", animation: "glisse", icone: "🤝" },
    ],
  },
  {
    cle: "filiere", nom: "Présenter une filière", icone: "💻",
    reglages: { modele: "partage", theme: "clair", musique: { type: "auto", style: "inspirant", volume: 45 } },
    scenes: [
      { titre: "Filière Informatique", texte: "Développement, réseaux, bureautique et maintenance", duree: 7, image: IMG("filiere-informatique"), couleur: "#0B22D6", animation: "zoom", icone: "💻" },
      { titre: "Ce que vous apprendrez", texte: "Pratique en atelier, projets réels, stage en entreprise", duree: 7, image: IMG("eleves-cefopexd"), couleur: "#138800", animation: "glisse", icone: "🛠️" },
      { titre: "Vos débouchés", texte: "Technicien, développeur, administrateur réseau, entrepreneur", duree: 7, image: IMG("campus-cefopexd"), couleur: "#E08F00", animation: "zoom", icone: "🏆" },
    ],
  },
  {
    cle: "annonce", nom: "Communiqué / information", icone: "📢",
    reglages: { modele: "journal", theme: "cefopexd", musique: { type: "auto", style: "calme", volume: 35 } },
    scenes: [
      { titre: "Communiqué de la Direction", texte: "Information importante pour les apprenants et les parents", duree: 7, image: IMG("batiment-cefopexd"), couleur: "#0B22D6", animation: "fixe", icone: "📢" },
      { titre: "Ce qui change", texte: "Écrivez ici l'information à transmettre", duree: 8, image: IMG("campus-cefopexd"), couleur: "#D01B00", animation: "zoom", icone: "💡" },
    ],
  },
  {
    cle: "pub", nom: "Publicité élégante", icone: "⭐",
    reglages: { modele: "affiche", theme: "elegant", musique: { type: "auto", style: "inspirant", volume: 50 } },
    scenes: [
      { titre: "L'excellence professionnelle", texte: "Former aujourd'hui les talents de demain", duree: 6, image: IMG("eleves-cefopexd"), couleur: "#C9A46A", animation: "zoom", icone: "⭐" },
      { titre: "CeFoPExD", texte: "Centre de Formation Professionnelle d'Excellence de Dévikinmé", duree: 6, image: IMG("campus-cefopexd"), couleur: "#C9A46A", animation: "glisse", icone: "🎓" },
    ],
  },
];

/* =============================================
   PRÉPARATION DE LA VIDÉO (avant la production)
   Modèle de présentation, thème, son, contacts, texte défilant ; modèles prêts.
   ============================================= */
export default function Habillage({ valeur, onChange, appliquerModele, duree }: {
  valeur: ReglagesHabillage; onChange: (v: ReglagesHabillage) => void; appliquerModele: (cle: string) => void; duree: number;
}) {
  const maj = (p: Partial<ReglagesHabillage>) => onChange({ ...valeur, ...p });
  const majContacts = (p: Partial<ContactsVideo>) => maj({ contacts: { ...valeur.contacts, ...p } });
  const m = valeur.musique;
  const volume = m.type === "aucune" ? 45 : m.volume;
  const [envoi, setEnvoi] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  const [ecoute, setEcoute] = useState(false);
  const entree = useRef<HTMLInputElement>(null);
  const essai = useRef<{ ctx: AudioContext; mu: Musique; fin: number } | null>(null);

  const arreterEcoute = () => {
    const e = essai.current;
    essai.current = null;
    setEcoute(false);
    if (!e) return;
    window.clearTimeout(e.fin);
    e.mu.arreter();
    window.setTimeout(() => void e.ctx.close().catch(() => {}), 500);
  };
  const ecouter = async () => {
    if (essai.current) return arreterEcoute();
    if (m.type === "aucune") return;
    const ctx = new AudioContext();
    void ctx.resume().catch(() => {});
    const mu = new Musique(ctx, ctx.destination, m, Math.min(15, Math.max(6, duree)));
    const fin = window.setTimeout(arreterEcoute, Math.min(15, Math.max(6, duree)) * 1000 + 300);
    essai.current = { ctx, mu, fin };
    setEcoute(true);
    await mu.demarrer();
  };

  const importerSon = async (f: File | undefined) => {
    if (entree.current) entree.current.value = "";
    if (!f) return;
    if (!f.type.startsWith("audio/")) { setErreur("Choisissez un fichier son (MP3, WAV, M4A, OGG…)."); return; }
    setErreur("");
    try {
      setEnvoi(0);
      const r = await envoyerFichier(f, "tv", "chaine", setEnvoi);
      maj({ musique: { type: "fichier", url: lienMediaTV(r.cle, r.stockage, r.nom), nom: f.name, volume } });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setEnvoi(null);
    }
  };

  return (
    <section className="g-card st-hab">
      <h2 className="form-section-title"><Wand2 size={17} /> Préparer la vidéo</h2>

      <div className="st-hab-bloc">
        <span className="st-hab-titre">Partir d&#39;un modèle prêt</span>
        <div className="st-hab-prets">
          {MODELES_PRETS.map((x) => (
            <button key={x.cle} type="button" onClick={() => appliquerModele(x.cle)}><b aria-hidden>{x.icone}</b> {x.nom}</button>
          ))}
        </div>
      </div>

      <div className="st-hab-bloc">
        <span className="st-hab-titre">Type de présentation</span>
        <div className="st-hab-modeles" role="radiogroup" aria-label="Type de présentation">
          {(Object.keys(MODELES_VIDEO) as ModeleVideo[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={valeur.modele === k} className={valeur.modele === k ? "is-on" : ""} onClick={() => maj({ modele: k })}>
              <i className={`st-hab-schema s-${k}`} aria-hidden><span /><span /><span /></i>
              <strong>{MODELES_VIDEO[k].nom}</strong><small>{MODELES_VIDEO[k].aide}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="st-hab-bloc">
        <span className="st-hab-titre">Thème</span>
        <div className="st-hab-themes" role="radiogroup" aria-label="Thème">
          {(Object.keys(THEMES_VIDEO) as ThemeVideo[]).map((k) => {
            const t = THEMES_VIDEO[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={valeur.theme === k} className={valeur.theme === k ? "is-on" : ""} onClick={() => maj({ theme: k })}>
                <i style={{ background: `rgb(${t.fond})`, borderColor: t.accent }}><span style={{ background: t.accent }} /></i>{t.nom}
              </button>
            );
          })}
        </div>
      </div>

      <div className="st-hab-bloc">
        <span className="st-hab-titre"><Music size={14} /> Son de la vidéo</span>
        <input ref={entree} type="file" accept="audio/*" hidden onChange={(e) => importerSon(e.target.files?.[0])} />
        <div className="st-hab-son">
          <select value={m.type === "auto" ? `auto:${m.style}` : m.type} onChange={(e) => {
            const v = e.target.value;
            if (v === "aucune") maj({ musique: { type: "aucune" } });
            else if (v === "fichier") entree.current?.click();
            else maj({ musique: { type: "auto", style: v.split(":")[1] as StyleMusique, volume } });
          }}>
            {(Object.keys(STYLES_MUSIQUE) as StyleMusique[]).map((k) => <option key={k} value={`auto:${k}`}>Musique automatique : {STYLES_MUSIQUE[k]}</option>)}
            <option value="fichier">{m.type === "fichier" ? `Son importé : ${m.nom}` : "Importer mon propre son…"}</option>
            <option value="aucune">Aucun son</option>
          </select>
          {m.type !== "aucune" && (
            <>
              <label className="st-hab-volume">Volume <input type="range" min={0} max={100} value={volume} onChange={(e) => maj({ musique: { ...m, volume: Number(e.target.value) } as MusiqueVideo })} /> <b>{volume} %</b></label>
              <button type="button" className="btn-hero-ghost btn-sm" onClick={ecouter}>{ecoute ? <><Square size={14} /> Arrêter</> : <><Play size={14} /> Écouter</>}</button>
            </>
          )}
          <button type="button" className="btn-hero-ghost btn-sm" onClick={() => entree.current?.click()} disabled={envoi !== null}>
            {envoi !== null ? <><Loader2 size={14} className="spin" /> {envoi} %</> : <><Upload size={14} /> Importer un son</>}
          </button>
        </div>
        <p className="field-hint">La musique automatique est composée par CeFoPExD TV : aucun droit d&#39;auteur à payer. Elle s&#39;adoucit au début et à la fin de la vidéo.</p>
        {erreur && <p className="form-error">{erreur}</p>}
      </div>

      <div className="st-hab-bloc">
        <span className="st-hab-titre"><Phone size={14} /> Contacts</span>
        <div className="st-hab-cases">
          <label className="g-check"><input type="checkbox" checked={valeur.contacts.finale} onChange={(e) => majContacts({ finale: e.target.checked })} /> Scène « Contactez-nous » à la fin</label>
          <label className="g-check"><input type="checkbox" checked={valeur.contacts.bandeau} onChange={(e) => majContacts({ bandeau: e.target.checked })} /> Coordonnées en bas de chaque scène</label>
        </div>
        <div className="form-grid">
          <label className="field"><span>Téléphone</span><input value={valeur.contacts.telephone ?? ""} maxLength={40} onChange={(e) => majContacts({ telephone: e.target.value })} /></label>
          <label className="field"><span>WhatsApp</span><input value={valeur.contacts.whatsapp ?? ""} maxLength={40} onChange={(e) => majContacts({ whatsapp: e.target.value })} /></label>
          <label className="field"><span>E-mail</span><input value={valeur.contacts.email ?? ""} maxLength={80} onChange={(e) => majContacts({ email: e.target.value })} /></label>
          <label className="field"><span>Site</span><input value={valeur.contacts.site ?? ""} maxLength={80} onChange={(e) => majContacts({ site: e.target.value })} /></label>
          <label className="field field-full"><span>Adresse</span><input value={valeur.contacts.adresse ?? ""} maxLength={120} onChange={(e) => majContacts({ adresse: e.target.value })} /></label>
        </div>
      </div>

      <div className="st-hab-bloc">
        <span className="st-hab-titre"><Type size={14} /> Texte défilant (facultatif)</span>
        <input className="st-hab-defilant" value={valeur.defilant} maxLength={300} onChange={(e) => maj({ defilant: e.target.value })} placeholder="Ex. : Inscriptions ouvertes · Rentrée le 5 octobre · Appelez le +228 70 88 13 06" />
      </div>
    </section>
  );
}
