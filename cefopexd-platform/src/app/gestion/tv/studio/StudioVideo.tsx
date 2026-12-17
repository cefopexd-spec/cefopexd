"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Clapperboard, Download, Film, ImagePlus, Loader2, Plus, RefreshCw, Save, Send, Trash2, Upload } from "lucide-react";
import { envoyerFichier, tailleFichier } from "@/lib/envoi-fichier";
import { CATEGORIES_TV, COULEURS_SCENE, ETIQUETTES, ICONES_VIDEO, MUSIQUE_DEFAUT, lienMediaTV, scenesAJouer, type ContenuTV, type Scene } from "@/lib/tv";
import { CONTACT } from "@/lib/site-content";
import Habillage, { MODELES_PRETS, type ReglagesHabillage } from "./Habillage";
import LecteurComposition from "@/components/tv/LecteurComposition";
import { dureeTotale, exporterComposition } from "@/components/tv/moteur";
import { enregistrerProduction } from "../actions";

/* =============================================
   STUDIO VIDÉO DE CEFOPEXD TV
   Produire une vidéo à partir de textes, d'images et de vidéos (ordinateur ou téléphone),
   la prévisualiser, l'exporter en fichier et la publier sur la chaîne.
   ============================================= */
const IMAGES_CENTRE = [
  "/images/campus-cefopexd.jpg", "/images/batiment-cefopexd.jpg", "/images/eleves-cefopexd.jpg",
  "/images/filiere-informatique.jpg", "/images/filiere-mecatronique-atelier.jpg", "/images/filiere-agro.jpg", "/images/filiere-energie.jpg",
];
const sceneVide = (i: number): Scene => ({
  image: IMAGES_CENTRE[i % IMAGES_CENTRE.length], video: null, titre: i ? "Nouvelle scène" : "Titre de la vidéo", texte: "",
  duree: 6, couleur: COULEURS_SCENE[i % 4].valeur, animation: "zoom",
});

export default function StudioVideo({ contenu, modeImport, publieur }: { contenu: ContenuTV | null; modeImport: boolean; publieur: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"composition" | "import">(contenu ? (contenu.type === "composition" ? "composition" : "import") : modeImport ? "import" : "composition");
  const [titre, setTitre] = useState(contenu?.titre ?? "");
  const [description, setDescription] = useState(contenu?.description ?? "");
  const [categorie, setCategorie] = useState(contenu?.categorie ?? "centre");
  const [etiquette, setEtiquette] = useState<string>(contenu?.etiquette ?? "nouveau");
  const [scenes, setScenes] = useState<Scene[]>(contenu?.composition?.scenes?.length ? contenu.composition.scenes : [sceneVide(0), sceneVide(1)]);
  const [apercu, setApercu] = useState<Scene[]>(scenes);
  const [envoi, setEnvoi] = useState<{ index: number; progres: number } | null>(null);
  const [fichier, setFichier] = useState<{ cle: string; stockage: string; nom: string; mime: string; taille?: number } | null>(
    contenu?.fichier_cle ? { cle: contenu.fichier_cle, stockage: contenu.fichier_stockage ?? "r2", nom: contenu.fichier_nom ?? "fichier", mime: contenu.fichier_mime ?? "" } : null);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok?: string; erreur?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const entree = useRef<HTMLInputElement>(null);
  const cible = useRef<number>(-1);
  const c0 = contenu?.composition;
  const [habillage, setHabillage] = useState<ReglagesHabillage>({
    modele: c0?.modele ?? "classique", theme: c0?.theme ?? "cefopexd", musique: c0?.musique ?? MUSIQUE_DEFAUT, defilant: c0?.defilant ?? "",
    contacts: c0?.contacts ?? { finale: true, bandeau: false, telephone: CONTACT.telephones[0], whatsapp: CONTACT.telephones[0], email: CONTACT.email, site: "www.cefopexd.com", adresse: CONTACT.adresse },
  });
  const aJouer = useMemo(() => scenesAJouer({ scenes, contacts: habillage.contacts }), [scenes, habillage.contacts]);
  const apercuJoue = useMemo(() => scenesAJouer({ scenes: apercu, contacts: habillage.contacts }), [apercu, habillage.contacts]);
  const total = useMemo(() => dureeTotale(aJouer), [aJouer]);
  const appliquerModele = (cle: string) => {
    const m = MODELES_PRETS.find((x) => x.cle === cle);
    if (!m) return;
    if (!window.confirm(`Appliquer le modèle « ${m.nom} » ? Les scènes actuelles seront remplacées (vous pourrez tout modifier ensuite).`)) return;
    setHabillage((h) => ({ ...h, ...m.reglages }));
    setScenes(m.scenes.map((x) => ({ ...x })));
    setApercu(m.scenes.map((x) => ({ ...x })));
    if (!titre) setTitre(m.nom);
  };

  const maj = (i: number, champ: Partial<Scene>) => setScenes((l) => l.map((s, j) => (j === i ? { ...s, ...champ } : s)));
  const deplacer = (i: number, d: number) => setScenes((l) => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const n = [...l];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  // Import d'un média depuis l'ordinateur ou le téléphone (scène = index ≥ 0, vidéo entière = -1)
  const ouvrirImport = (i: number) => { cible.current = i; entree.current?.click(); };
  const importer = async (liste: FileList | null) => {
    const f = liste?.[0];
    if (entree.current) entree.current.value = "";
    if (!f) return;
    if (!/^(video|image)\//.test(f.type)) { setMessage({ erreur: "Choisissez une vidéo ou une image." }); return; }
    const i = cible.current;
    setMessage({});
    try {
      setEnvoi({ index: i, progres: 0 });
      const r = await envoyerFichier(f, "tv", "chaine", (p) => setEnvoi({ index: i, progres: p }));
      const url = lienMediaTV(r.cle, r.stockage, r.nom);
      if (i >= 0) maj(i, f.type.startsWith("video/") ? { video: url, image: null } : { image: url, video: null });
      else setFichier({ cle: r.cle, stockage: r.stockage, nom: r.nom, mime: r.mime, taille: r.taille });
      if (i < 0 && !titre) setTitre(f.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      setMessage({ erreur: e instanceof Error ? e.message : "Import impossible." });
    } finally {
      setEnvoi(null);
    }
  };

  const enregistrer = async (publier: boolean) => {
    setOccupe(true);
    setMessage({});
    const r = await enregistrerProduction({
      id: contenu?.id, titre, description, categorie, etiquette: etiquette || null, publier,
      type: mode === "composition" ? "composition" : fichier?.mime.startsWith("image/") ? "image" : "video",
      scenes: mode === "composition" ? scenes : undefined,
      habillage: mode === "composition" ? habillage : undefined,
      fichier: mode === "import" ? fichier : null,
    });
    setOccupe(false);
    setMessage(r);
    if (r.id && !contenu) router.replace(`/gestion/tv/studio?id=${r.id}`);
    else router.refresh();
  };

  const exporter = async () => {
    setMessage({});
    try {
      setExportPct(0);
      const blob = await exporterComposition(aJouer, setExportPct, habillage);
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(titre || "CeFoPExD-TV").replace(/[^\p{L}\p{N}]+/gu, "-")}.${ext}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      setMessage({ ok: `Vidéo exportée (${tailleFichier(blob.size)}, .${ext}) : partagez-la sur les réseaux sociaux ou envoyez-la par CeFoPExD Chat.` });
    } catch (e) {
      setMessage({ erreur: e instanceof Error ? e.message : "Export impossible." });
    } finally {
      setExportPct(null);
    }
  };

  return (
    <div className="st-tv">
      <input ref={entree} type="file" accept="video/*,image/*" hidden onChange={(e) => importer(e.target.files)} />
      <nav className="g-tabs" aria-label="Type de production">
        <button type="button" className={mode === "composition" ? "is-active" : ""} onClick={() => setMode("composition")} disabled={!!contenu && contenu.type !== "composition"}><Clapperboard size={15} /> Produire à partir de textes et d&#39;images</button>
        <button type="button" className={mode === "import" ? "is-active" : ""} onClick={() => setMode("import")} disabled={!!contenu && contenu.type === "composition"}><Upload size={15} /> Importer une vidéo ou une image</button>
      </nav>

      <section className="g-card g-form">
        <div className="form-grid">
          <label className="field field-full"><span>Titre *</span><input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={160} placeholder="Ex. : Journée portes ouvertes 2027" /></label>
          <label className="field field-full"><span>Description</span><textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></label>
          <label className="field"><span>Rubrique</span>
            <select value={categorie} onChange={(e) => setCategorie(e.target.value)}>{Object.entries(CATEGORIES_TV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="field"><span>Étiquette</span>
            <select value={etiquette} onChange={(e) => setEtiquette(e.target.value)}><option value="">Aucune</option>{Object.entries(ETIQUETTES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </label>
        </div>
      </section>

      {mode === "composition" && <Habillage valeur={habillage} onChange={setHabillage} appliquerModele={appliquerModele} duree={total} />}

      {mode === "composition" ? (
        <div className="st-tv-grille">
          <section className="st-tv-scenes">
            {scenes.map((s, i) => (
              <article key={i} className="g-card st-tv-scene">
                <header>
                  <strong>Scène {i + 1}</strong>
                  <span className="g-muted">{s.duree} s</span>
                  <span className="st-tv-outils">
                    <button type="button" onClick={() => deplacer(i, -1)} aria-label="Monter" disabled={i === 0}><ArrowUp size={15} /></button>
                    <button type="button" onClick={() => deplacer(i, 1)} aria-label="Descendre" disabled={i === scenes.length - 1}><ArrowDown size={15} /></button>
                    <button type="button" onClick={() => setScenes((l) => l.filter((_, j) => j !== i))} aria-label="Supprimer" disabled={scenes.length === 1}><Trash2 size={15} /></button>
                  </span>
                </header>
                <div className="st-tv-media">
                  {s.video ? <span className="st-tv-vignette is-video"><Film size={22} /> Vidéo importée</span>
                    : s.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.image} alt="" className="st-tv-vignette" />
                    ) : <span className="st-tv-vignette">Aucun fond</span>}
                  <div className="st-tv-choix">
                    <div className="st-tv-images">
                      {IMAGES_CENTRE.map((u) => (
                        <button key={u} type="button" className={s.image === u ? "is-actif" : ""} onClick={() => maj(i, { image: u, video: null })} aria-label="Image du centre">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u} alt="" />
                        </button>
                      ))}
                    </div>
                    <button type="button" className="btn-hero-ghost btn-sm" onClick={() => ouvrirImport(i)} disabled={!!envoi}>
                      {envoi?.index === i ? <><Loader2 size={14} className="spin" /> {envoi.progres} %</> : <><ImagePlus size={14} /> Importer image ou vidéo</>}
                    </button>
                  </div>
                </div>
                <div className="field"><span>Icône</span>
                  <div className="st-tv-icones">
                    <button type="button" className={!s.icone ? "is-actif" : ""} onClick={() => maj(i, { icone: null })} aria-label="Sans icône">∅</button>
                    {ICONES_VIDEO.map((ic) => <button key={ic} type="button" className={s.icone === ic ? "is-actif" : ""} onClick={() => maj(i, { icone: ic })} aria-label={`Icône ${ic}`}>{ic}</button>)}
                  </div>
                </div>
                <label className="field"><span>Titre de la scène</span><input value={s.titre} maxLength={160} onChange={(e) => maj(i, { titre: e.target.value })} /></label>
                <label className="field"><span>Texte</span><textarea rows={2} value={s.texte ?? ""} maxLength={400} onChange={(e) => maj(i, { texte: e.target.value })} placeholder="Informations, dates, contacts…" /></label>
                <div className="st-tv-ligne">
                  <label className="field"><span>Durée</span>
                    <select value={s.duree} onChange={(e) => maj(i, { duree: Number(e.target.value) })}>{[3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 30, 45, 60].map((d) => <option key={d} value={d}>{d} s</option>)}</select>
                  </label>
                  <label className="field"><span>Mouvement</span>
                    <select value={s.animation ?? "zoom"} onChange={(e) => maj(i, { animation: e.target.value as Scene["animation"] })}>
                      <option value="zoom">Zoom lent</option><option value="glisse">Glissement</option><option value="fixe">Fixe</option>
                    </select>
                  </label>
                  <div className="field"><span>Couleur</span>
                    <div className="st-tv-couleurs">
                      {COULEURS_SCENE.map((c) => (
                        <button key={c.valeur} type="button" title={c.nom} aria-label={c.nom} className={s.couleur === c.valeur ? "is-actif" : ""} style={{ background: c.valeur }} onClick={() => maj(i, { couleur: c.valeur })} />
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
            <button type="button" className="btn-hero-ghost st-tv-ajout" onClick={() => setScenes((l) => [...l, sceneVide(l.length)])}><Plus size={16} /> Ajouter une scène</button>
          </section>

          <aside className="st-tv-apercu">
            <div className="g-card">
              <h2 className="form-section-title">Aperçu · {total} s</h2>
              <LecteurComposition key={JSON.stringify(apercuJoue)} scenes={apercuJoue} habillage={habillage} boucle />
              <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setApercu(scenes)}><RefreshCw size={14} /> Actualiser l&#39;aperçu</button>
              <button type="button" className="btn-hero-ghost btn-sm" onClick={exporter} disabled={exportPct !== null}>
                {exportPct !== null ? <><Loader2 size={14} className="spin" /> Export… {exportPct} %</> : <><Download size={14} /> Exporter la vidéo (fichier)</>}
              </button>
              <p className="field-hint">L&#39;export se fait en temps réel ({total} s) : gardez cet onglet ouvert au premier plan.</p>
            </div>
          </aside>
        </div>
      ) : (
        <section className="g-card st-tv-import">
          <button type="button" className="tv-depot" onClick={() => ouvrirImport(-1)} disabled={!!envoi}>
            {envoi ? <Loader2 size={24} className="spin" /> : <Upload size={24} />}
            <span>{envoi ? `Envoi… ${envoi.progres} %` : fichier ? `${fichier.nom}${fichier.taille ? ` · ${tailleFichier(fichier.taille)}` : ""} — cliquer pour remplacer` : "Choisir une vidéo ou une image depuis l'ordinateur ou le téléphone"}</span>
          </button>
          {fichier && (fichier.mime.startsWith("video/")
            ? <video src={lienMediaTV(fichier.cle, fichier.stockage, fichier.nom)} controls className="st-tv-lecteur" />
            : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lienMediaTV(fichier.cle, fichier.stockage, fichier.nom)} alt="" className="st-tv-lecteur" />
            ))}
          <p className="field-hint">Formats courants acceptés (MP4, WebM, MOV, JPG, PNG…). Une vidéo exportée du studio peut aussi être importée ici.</p>
        </section>
      )}

      {message.erreur && <div className="form-error" role="alert">{message.erreur}</div>}
      {message.ok && <div className="form-ok" role="status">{message.ok}</div>}
      <div className="g-tv-actions st-tv-barre">
        <button type="button" className="btn-hero-ghost" onClick={() => enregistrer(false)} disabled={occupe}><Save size={16} /> Enregistrer le brouillon</button>
        <button type="button" className="btn-hero-red" onClick={() => enregistrer(true)} disabled={occupe}>{occupe ? <Loader2 size={16} className="spin" /> : <Send size={16} />} {publieur ? "Publier sur CeFoPExD TV" : "Soumettre à la validation du DG"}</button>
      </div>
    </div>
  );
}
