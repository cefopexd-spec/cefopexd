"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { CheckSquare, Clapperboard, Eye, Megaphone, Maximize2, Minimize2, Play, Radio, Repeat, Settings2, Upload } from "lucide-react";
import { usePleinEcran } from "@/lib/plein-ecran";
import { createClient } from "@/lib/supabase/client";
import { PartagerLien } from "@/app/classe/[id]/Outils";
import {
  CATEGORIES_TV, ETIQUETTES, TV, dureeComposition, sourceContenu, texteDureeTV,
  MUSIQUE_DEFAUT, scenesAJouer, type ContenuTV, type DirectTV as Direct, type MessageBandeau,
} from "@/lib/tv";
import LecteurComposition from "./LecteurComposition";

const DirectTV = dynamic(() => import("./DirectTV"), { ssr: false });

/* =============================================
   ÉCRAN CEFOPEXD TV : direct, vidéos à la une, actualités, nouveautés,
   œuvres des étudiants, bandeau de messages défilants
   ============================================= */
const FILTRES: { cle: string; label: string }[] = [
  { cle: "tout", label: "Tout" },
  { cle: "une", label: "À la une" },
  { cle: "actualite", label: "Actualités" },
  { cle: "nouveau", label: "Nouveau" },
  { cle: "filiere", label: "Filières" },
  { cle: "etudiant", label: "Œuvres des étudiants" },
  { cle: "evenement", label: "Événements" },
];

function Bandeau({ messages, position }: { messages: MessageBandeau[]; position: "haut" | "bas" }) {
  const liste = messages.filter((m) => m.position === position);
  if (!liste.length) return null;
  const contenu = liste.map((m) => (
    <span key={m.id} className="tv-bandeau-msg">
      {m.lien ? <Link href={m.lien}>{m.texte}</Link> : m.texte}
    </span>
  ));
  return (
    <div className={`tv-bandeau is-${position}`} role="marquee" aria-label={position === "haut" ? "Informations" : "Annonces du centre"}>
      <span className="tv-bandeau-tag">{position === "haut" ? "Info" : "CeFoPExD"}</span>
      <div className="tv-bandeau-piste">
        <div className="tv-bandeau-defile" style={{ animationDuration: `${Math.max(18, liste.reduce((s, m) => s + m.texte.length, 0) / 5)}s` }}>
          {contenu}{contenu}
        </div>
      </div>
    </div>
  );
}

function Miniature({ c }: { c: ContenuTV }) {
  const src = c.miniature || c.composition?.scenes?.[0]?.image || (c.type === "image" ? sourceContenu(c) : null);
  return (
    <span className="tv-mini-image">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading="lazy" /> : <Clapperboard size={30} />}
      <Play size={22} className="tv-mini-play" />
      {c.etiquette && <em className={`tv-etiquette ${ETIQUETTES[c.etiquette].className}`}>{ETIQUETTES[c.etiquette].label}</em>}
    </span>
  );
}

export default function EcranTV({
  contenus, bandeau, directs, initial, peutProposer, admin = false,
}: { contenus: ContenuTV[]; bandeau: MessageBandeau[]; directs: Direct[]; initial?: string | null; peutProposer: boolean; admin?: boolean }) {
  const enDirect = directs.find((d) => d.statut === "en_direct") ?? null;
  const [courant, setCourant] = useState<string>(() =>
    initial && contenus.some((c) => c.id === initial) ? initial : enDirect ? `direct:${enDirect.id}` : contenus[0]?.id ?? "");
  const [filtre, setFiltre] = useState("tout");
  const [continu, setContinu] = useState(true);
  const ecran = useRef<HTMLDivElement>(null);
  const vus = useRef(new Set<string>());

  const liste = useMemo(() => contenus.filter((c) =>
    filtre === "tout" ? true : ["une", "actualite", "nouveau"].includes(filtre) ? c.etiquette === filtre : c.categorie === filtre), [contenus, filtre]);
  const contenu = contenus.find((c) => c.id === courant) ?? null;
  const direct = courant.startsWith("direct:") ? directs.find((d) => `direct:${d.id}` === courant) ?? null : null;

  // Vue comptée une fois par contenu et par visite
  useEffect(() => {
    if (!contenu || vus.current.has(contenu.id)) return;
    vus.current.add(contenu.id);
    createClient().rpc("tv_vue", { p_id: contenu.id }).then(() => {}, () => {});
  }, [contenu]);

  const suivant = useCallback(() => {
    if (!continu || !contenus.length) return;
    const ordre = liste.length ? liste : contenus;
    const i = ordre.findIndex((c) => c.id === courant);
    setCourant(ordre[(i + 1) % ordre.length].id);
  }, [continu, contenus, liste, courant]);

  // Images : affichées 10 secondes en lecture continue
  useEffect(() => {
    if (contenu?.type !== "image" || !continu) return;
    const t = window.setTimeout(suivant, 10000);
    return () => window.clearTimeout(t);
  }, [contenu, continu, suivant]);

  const choisir = (id: string) => {
    setCourant(id);
    ecran.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // Plein écran réel ; sur iPhone et dans l'application, le lecteur couvre tout l'écran (fond noir)
  const { plein, css: pleinCss, basculer: pleinEcran } = usePleinEcran(ecran);

  const src = contenu ? sourceContenu(contenu) : null;
  const scenes = useMemo(() => scenesAJouer(contenu?.composition), [contenu]);
  // Habillage de la vidéo ; sans réglage de son, une musique de pub est ajoutée automatiquement
  const habillage = useMemo(() => {
    const c = contenu?.composition;
    return { modele: c?.modele, theme: c?.theme, contacts: c?.contacts, defilant: c?.defilant, musique: c?.musique ?? MUSIQUE_DEFAUT };
  }, [contenu]);

  return (
    <div className="tv-page">
      {admin && (
        <nav className="tv-admin" aria-label="Administration de CeFoPExD TV">
          <span className="tv-admin-titre"><Settings2 size={16} /> Administration de la chaîne</span>
          <div className="tv-admin-liens">
            <Link href="/gestion/tv/studio"><Clapperboard size={15} /> Produire une vidéo</Link>
            <Link href="/gestion/tv/studio?mode=import"><Upload size={15} /> Importer</Link>
            <Link href="/gestion/tv?statut=en_attente"><CheckSquare size={15} /> Œuvres à valider</Link>
            <Link href="/gestion/tv?onglet=directs"><Radio size={15} /> Directs</Link>
            <Link href="/gestion/tv?onglet=bandeau"><Megaphone size={15} /> Bandeau</Link>
            <Link href="/gestion/tv" className="is-principal">Gérer la chaîne</Link>
          </div>
        </nav>
      )}
      <Bandeau messages={bandeau} position="haut" />

      <section className="tv-scene" aria-label="Écran de CeFoPExD TV">
        <div className={`tv-ecran ${pleinCss ? "is-plein" : ""}`} ref={ecran}>
          {direct ? <DirectTV key={direct.id} direct={direct} />
            : contenu?.type === "composition" ? <LecteurComposition key={contenu.id} scenes={scenes} habillage={habillage} onFin={suivant} />
            : contenu?.type === "video" && src ? <video key={contenu.id} src={src} controls autoPlay playsInline onEnded={suivant} className="tv-video" />
            : contenu?.type === "image" && src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={contenu.id} src={src} alt={contenu.titre} className="tv-image" />
            ) : <div className="tv-direct-attente"><Clapperboard size={30} /><p>La programmation arrive bientôt.</p></div>}
          {direct && <span className="tv-live-badge"><Radio size={14} /> EN DIRECT</span>}
          <button type="button" className="tv-plein" onClick={pleinEcran} aria-label={plein ? "Quitter le plein écran" : "Plein écran"}>{plein ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
        </div>

        <div className="tv-infos">
          <div className="tv-infos-tete">
            <span className="tv-chaine"><span className="tv-point" /> {TV.nom}</span>
            {contenu?.etiquette && <em className={`tv-etiquette ${ETIQUETTES[contenu.etiquette].className}`}>{ETIQUETTES[contenu.etiquette].label}</em>}
            {contenu && <span className="tv-cat">{CATEGORIES_TV[contenu.categorie] ?? ""}</span>}
          </div>
          <h1>{direct ? direct.titre : contenu?.titre ?? TV.slogan}</h1>
          {direct?.theme && <p>{direct.theme}</p>}
          {contenu?.description && !direct && <p>{contenu.description}</p>}
          {contenu?.auteur_nom && !direct && <p className="tv-auteur">Réalisé par {contenu.auteur_nom}{contenu.filiere ? ` · ${contenu.filiere}` : ""}</p>}
        </div>
        <div className="tv-barre">
          <div className="tv-infos-actions">
            <label className="tv-continu"><input type="checkbox" checked={continu} onChange={(e) => setContinu(e.target.checked)} /> <Repeat size={14} /> Lecture continue</label>
            {contenu && !direct && <span className="tv-vues"><Eye size={14} /> {contenu.vues + 1} vues</span>}
          </div>
          <div className="tv-partage">
            <span className="tv-partage-titre">Partager</span>
            <PartagerLien compact chemin={direct ? "/tv" : contenu ? `/tv?v=${contenu.id}` : "/tv"} titre={direct ? `${direct.titre} — en direct sur ${TV.nom}` : contenu?.titre ?? TV.nom} />
          </div>
        </div>
      </section>

      {directs.length > 0 && (
        <section className="tv-directs">
          {directs.map((d) => (
            <button key={d.id} type="button" className={`tv-direct-carte ${courant === `direct:${d.id}` ? "is-actif" : ""}`} onClick={() => choisir(`direct:${d.id}`)}>
              <Radio size={18} />
              <span><strong>{d.titre}</strong><small>{d.statut === "en_direct" ? "En direct maintenant" : `Le ${new Date(d.debut).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lome" })}`}</small></span>
            </button>
          ))}
        </section>
      )}

      <section className="tv-programme" aria-label="Programme">
        <div className="tv-programme-tete">
          <h2>Au programme</h2>
          <div className="tv-filtres" role="tablist">
            {FILTRES.map((f) => (
              <button key={f.cle} type="button" role="tab" aria-selected={filtre === f.cle} className={filtre === f.cle ? "is-actif" : ""} onClick={() => setFiltre(f.cle)}>{f.label}</button>
            ))}
          </div>
          {peutProposer && <Link href="/tv/proposer" className="btn-hero-ghost btn-sm tv-proposer"><Upload size={15} /> Proposer mon œuvre</Link>}
        </div>
        {liste.length === 0 && <p className="tv-vide">Aucun contenu dans cette rubrique pour le moment.</p>}
        <div className="tv-grille">
          {liste.map((c) => (
            <button key={c.id} type="button" className={`tv-mini ${c.id === courant ? "is-actif" : ""}`} onClick={() => choisir(c.id)}>
              <Miniature c={c} />
              <span className="tv-mini-texte">
                <strong>{c.titre}</strong>
                <small>{[CATEGORIES_TV[c.categorie], c.auteur_nom, texteDureeTV(c.type === "composition" ? dureeComposition(c.composition) : c.duree_s)].filter(Boolean).join(" · ")}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <Bandeau messages={bandeau} position="bas" />
    </div>
  );
}
