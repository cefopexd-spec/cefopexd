"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  ArrowLeft, ArrowRight, BadgeCheck, CircleAlert, DoorOpen, Loader2, LogIn, LogOut, RotateCcw, ShieldCheck, UserPlus, UserRoundSearch, UsersRound,
} from "lucide-react";
import TelechargerDocument from "@/components/TelechargerDocument";
import Capture, { type Photo } from "./Capture";
import {
  DEJA_VENU, GUIDE_VISITEUR, MOTIFS, PIECES, dateLome, dureeVisite, heureLome, pieceLabel, pieceMasquee, type VisiteurPublic,
} from "@/lib/visiteurs";

const MEMOIRE = "cefopexd-visiteur";
const SITE = "https://www.cefopexd.com";

type Etape = "chargement" | "accueil" | "retrouver" | "selfie" | "recto" | "verso" | "infos" | "envoi" | "connu" | "fiche" | "ferme";
type Infos = { nom: string; prenom: string; telephone: string; piece_type: string; piece_numero: string; provenance: string; motif: string; personne: string };
const VIDE: Infos = { nom: "", prenom: "", telephone: "", piece_type: "cni", piece_numero: "", provenance: "", motif: MOTIFS[0], personne: "" };

async function appeler(champs: Record<string, string | Blob>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(champs)) fd.append(k, v);
  const r = await fetch("/api/visiteurs", { method: "POST", body: fd });
  const j = (await r.json().catch(() => ({}))) as { erreur?: string; visiteur?: VisiteurPublic | null; porte?: boolean; agent?: boolean };
  if (!r.ok) throw new Error(j.erreur ?? "Le serveur ne répond pas : vérifiez votre connexion.");
  return j;
}

/* Photo du serveur → image intégrée (pour l'enregistrement de la fiche en PDF / image) */
async function enDataUrl(url: string) {
  try {
    const b = await (await fetch(url)).blob();
    return await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); });
  } catch { return url; }
}

const ETAPES_NOUVEAU: { k: Etape; l: string }[] = [
  { k: "selfie", l: "Selfie" }, { k: "recto", l: "Recto" }, { k: "verso", l: "Verso" }, { k: "infos", l: "Infos" }, { k: "fiche", l: "Fiche" },
];

export default function Portail({ code, jetonUrl }: { code: string; jetonUrl: string }) {
  const [etape, setEtape] = useState<Etape>("chargement");
  const [porte, setPorte] = useState(false);
  const [agent, setAgent] = useState(false);
  const [pourAutrui, setPourAutrui] = useState(false);
  const [visiteur, setVisiteur] = useState<VisiteurPublic | null>(null);
  const [photos, setPhotos] = useState<{ selfie: Photo | null; recto: Photo | null; verso: Photo | null }>({ selfie: null, recto: null, verso: null });
  const [infos, setInfos] = useState<Infos>(VIDE);
  const [accord, setAccord] = useState(false);
  const [erreur, setErreur] = useState("");
  const [travail, setTravail] = useState(false);
  const [derniereAction, setDerniereAction] = useState<"arrivee" | "sortie">("arrivee");
  const [photoFiche, setPhotoFiche] = useState("");
  const [qrPerso, setQrPerso] = useState("");
  const [retrouver, setRetrouver] = useState({ telephone: "", piece_numero: "" });

  const memoriser = useCallback((v: VisiteurPublic | null) => {
    try {
      if (v && !pourAutrui) localStorage.setItem(MEMOIRE, v.jeton);
    } catch { /* stockage indisponible */ }
  }, [pourAutrui]);

  const oublier = () => {
    try { localStorage.removeItem(MEMOIRE); } catch { /* rien */ }
    setVisiteur(null); setPhotos({ selfie: null, recto: null, verso: null }); setInfos(VIDE); setAccord(false); setErreur("");
    setEtape(porte ? "accueil" : "ferme");
  };

  // Au chargement : la porte est-elle ouverte, et ce téléphone connaît-il déjà un visiteur ?
  useEffect(() => {
    (async () => {
      let jeton = jetonUrl;
      try { if (!jeton) jeton = localStorage.getItem(MEMOIRE) ?? ""; } catch { /* rien */ }
      try {
        const r = await appeler({ action: "etat", code, jeton });
        setPorte(!!r.porte); setAgent(!!r.agent); setPourAutrui(!!r.agent);
        if (r.visiteur) {
          setVisiteur(r.visiteur);
          if (!r.agent) try { localStorage.setItem(MEMOIRE, r.visiteur.jeton); } catch { /* rien */ }
          setEtape("connu");
        } else {
          if (jeton && !jetonUrl) try { localStorage.removeItem(MEMOIRE); } catch { /* rien */ }
          setEtape(r.porte ? "accueil" : "ferme");
        }
      } catch (e) {
        setErreur((e as Error).message);
        setEtape("ferme");
      }
    })();
  }, [code, jetonUrl]);

  // Fiche : photo intégrée et QR code personnel
  useEffect(() => {
    if (etape !== "fiche" || !visiteur) return;
    (async () => {
      setPhotoFiche(photos.selfie?.url ? await enDataUrl(photos.selfie.url) : visiteur.photo ? await enDataUrl(visiteur.photo) : "");
      setQrPerso(await QRCode.toDataURL(`${SITE}/visiteur?j=${visiteur.jeton}`, { width: 360, margin: 1, errorCorrectionLevel: "M", color: { dark: "#050B47", light: "#FFFFFF" } }));
    })();
  }, [etape, visiteur, photos.selfie]);

  const envoyer = async (action: "arrivee" | "sortie") => {
    if (!visiteur) return;
    setTravail(true); setErreur("");
    try {
      const r = await appeler({ action, code, jeton: visiteur.jeton, motif: infos.motif, personne: infos.personne, pour_autrui: pourAutrui ? "1" : "0" });
      setVisiteur(r.visiteur ?? visiteur);
      memoriser(r.visiteur ?? visiteur);
      setDerniereAction(action);
      setEtape("fiche");
    } catch (e) {
      setErreur((e as Error).message);
    } finally { setTravail(false); }
  };

  const inscrire = async () => {
    if (!photos.selfie || !photos.recto || !photos.verso) { setErreur("Il manque une photo."); return; }
    if (!accord) { setErreur("Cochez la case d'accord pour continuer."); return; }
    setTravail(true); setErreur(""); setEtape("envoi");
    try {
      const r = await appeler({
        action: "nouveau", code, pour_autrui: pourAutrui ? "1" : "0", ...infos,
        photo: photos.selfie.blob, recto: photos.recto.blob, verso: photos.verso.blob,
      });
      setVisiteur(r.visiteur ?? null);
      memoriser(r.visiteur ?? null);
      setDerniereAction("arrivee");
      setEtape("fiche");
    } catch (e) {
      setErreur((e as Error).message);
      setEtape("infos");
    } finally { setTravail(false); }
  };

  const chercher = async () => {
    setTravail(true); setErreur("");
    try {
      const r = await appeler({ action: "retrouver", code, ...retrouver });
      setVisiteur(r.visiteur ?? null);
      memoriser(r.visiteur ?? null);
      setEtape("connu");
    } catch (e) {
      setErreur((e as Error).message);
    } finally { setTravail(false); }
  };

  const recommencer = () => {
    setVisiteur(null); setPhotos({ selfie: null, recto: null, verso: null }); setInfos(VIDE); setAccord(false); setErreur("");
    setPhotoFiche(""); setQrPerso("");
    setEtape("accueil");
  };

  const maj = (k: keyof Infos) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setInfos((x) => ({ ...x, [k]: e.target.value }));
  const indexEtape = ETAPES_NOUVEAU.findIndex((x) => x.k === (etape === "envoi" ? "infos" : etape));
  const nouveauEnCours = indexEtape >= 0 && etape !== "fiche" || (etape === "fiche" && !!photos.selfie);
  const nomComplet = visiteur ? `${visiteur.prenom} ${visiteur.nom}`.trim() : "";

  return (
    <div className="vi-page">
      <header className="vi-tete">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-cefopexd.png" alt="CeFoPExD" />
        <div>
          <strong>Accueil des visiteurs</strong>
          <span>CeFoPExD · Contrôle d&#39;accès au portail</span>
        </div>
        {agent && <em className="vi-agent"><ShieldCheck size={14} /> Agent</em>}
      </header>

      {nouveauEnCours && (
        <ol className="vi-progression" aria-label="Étapes">
          {ETAPES_NOUVEAU.map((x, i) => (
            <li key={x.k} className={i < indexEtape ? "is-fait" : i === indexEtape ? "is-actif" : ""}><b>{i + 1}</b><span>{x.l}</span></li>
          ))}
        </ol>
      )}

      {erreur && <div className="vi-erreur" role="alert"><CircleAlert size={18} /> {erreur}</div>}

      {etape === "chargement" && <p className="vi-attente"><Loader2 size={22} className="spin" /> Préparation de l&#39;accueil…</p>}

      {etape === "ferme" && (
        <section className="vi-carte">
          <DoorOpen size={34} className="vi-ico" />
          <h1>Scannez le QR code du portail</h1>
          <p>Pour enregistrer votre visite, scannez avec l&#39;appareil photo de votre téléphone le QR code affiché au portail du centre CeFoPExD, ou présentez-vous au gardien.</p>
        </section>
      )}

      {etape === "accueil" && (
        <section className="vi-carte">
          <h1>Bienvenue au CeFoPExD</h1>
          <p>Enregistrez votre visite en moins de 2 minutes, sans compte ni application.</p>
          {agent && (
            <label className="vi-case">
              <input type="checkbox" checked={pourAutrui} onChange={(e) => setPourAutrui(e.target.checked)} />
              <span>J&#39;enregistre <b>à la place d&#39;un visiteur</b> (ce téléphone ne le retiendra pas).</span>
            </label>
          )}
          <ol className="vi-guide">
            {GUIDE_VISITEUR.slice(1).map((g, i) => (
              <li key={g.t}><b>{i + 1}</b><div><strong>{g.t}</strong><span>{g.d}</span></div></li>
            ))}
          </ol>
          <div className="vi-choix">
            <button type="button" className="vi-btn vi-btn-grand" onClick={() => { setErreur(""); setEtape("selfie"); }}>
              <UserPlus size={20} /> Première visite : je m&#39;enregistre
            </button>
            <button type="button" className="vi-btn is-clair vi-btn-grand" onClick={() => { setErreur(""); setEtape("retrouver"); }}>
              <UserRoundSearch size={20} /> Déjà venu : me retrouver
            </button>
          </div>
          <p className="vi-note">{DEJA_VENU}</p>
        </section>
      )}

      {etape === "retrouver" && (
        <section className="vi-carte">
          <h1>Vous êtes déjà venu</h1>
          <p>Indiquez le téléphone et le numéro de la pièce donnés lors de votre première visite.</p>
          <div className="vi-form">
            <label>Téléphone<input type="tel" inputMode="tel" autoComplete="tel" value={retrouver.telephone} onChange={(e) => setRetrouver((x) => ({ ...x, telephone: e.target.value }))} placeholder="+228 90 00 00 00" /></label>
            <label>Numéro de la pièce d&#39;identité<input value={retrouver.piece_numero} onChange={(e) => setRetrouver((x) => ({ ...x, piece_numero: e.target.value }))} autoCapitalize="characters" /></label>
          </div>
          <div className="vi-boutons">
            <button type="button" className="vi-btn is-clair" onClick={() => setEtape("accueil")}><ArrowLeft size={18} /> Retour</button>
            <button type="button" className="vi-btn" onClick={chercher} disabled={travail}>{travail ? <Loader2 size={18} className="spin" /> : <UserRoundSearch size={18} />} Me retrouver</button>
          </div>
        </section>
      )}

      {etape === "selfie" && (
        <section className="vi-carte">
          <Capture key="selfie" mode="visage" titre="Étape 1 · Votre selfie" consigne="Placez votre visage dans l'ovale, bien éclairé, sans lunettes de soleil ni casquette. Le gardien peut aussi prendre la photo (bouton de changement de caméra)."
            photo={photos.selfie} onValider={(p) => { setPhotos((x) => ({ ...x, selfie: p })); setEtape("recto"); }} />
          <button type="button" className="vi-retour" onClick={() => setEtape("accueil")}><ArrowLeft size={16} /> Annuler</button>
        </section>
      )}

      {etape === "recto" && (
        <section className="vi-carte">
          <Capture key="recto" mode="carte" titre="Étape 2 · Pièce d'identité : RECTO" consigne="Posez la pièce à plat (face avec la photo), remplissez le cadre, sans reflet. Toute pièce officielle avec photo est acceptée."
            photo={photos.recto} onValider={(p) => { setPhotos((x) => ({ ...x, recto: p })); setEtape("verso"); }} />
          <button type="button" className="vi-retour" onClick={() => setEtape("selfie")}><ArrowLeft size={16} /> Revenir au selfie</button>
        </section>
      )}

      {etape === "verso" && (
        <section className="vi-carte">
          <Capture key="verso" mode="carte" titre="Étape 3 · Pièce d'identité : VERSO" consigne="Retournez la pièce et photographiez l'arrière dans le cadre. Pour un passeport : la page des signatures ou la page suivante."
            photo={photos.verso} onValider={(p) => { setPhotos((x) => ({ ...x, verso: p })); setEtape("infos"); }} />
          <button type="button" className="vi-retour" onClick={() => setEtape("recto")}><ArrowLeft size={16} /> Revenir au recto</button>
        </section>
      )}

      {(etape === "infos" || etape === "envoi") && (
        <section className="vi-carte">
          <h1>Étape 4 · Vos informations</h1>
          <div className="vi-miniatures">
            {(["selfie", "recto", "verso"] as const).map((k) => photos[k] && (
              <button key={k} type="button" onClick={() => setEtape(k)} title="Reprendre cette photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[k]!.url} alt={k} /><span>{k === "selfie" ? "Selfie" : k === "recto" ? "Recto" : "Verso"}</span>
              </button>
            ))}
          </div>
          <div className="vi-form">
            <div className="vi-ligne">
              <label>Nom<input value={infos.nom} onChange={maj("nom")} autoComplete="family-name" autoCapitalize="characters" required /></label>
              <label>Prénom(s)<input value={infos.prenom} onChange={maj("prenom")} autoComplete="given-name" required /></label>
            </div>
            <label>Téléphone<input type="tel" inputMode="tel" value={infos.telephone} onChange={maj("telephone")} autoComplete="tel" placeholder="+228 90 00 00 00" required /></label>
            <div className="vi-ligne">
              <label>Pièce présentée
                <select value={infos.piece_type} onChange={maj("piece_type")}>{PIECES.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}</select>
              </label>
              <label>Numéro de la pièce<input value={infos.piece_numero} onChange={maj("piece_numero")} autoCapitalize="characters" required /></label>
            </div>
            <label>Motif de la visite
              <select value={infos.motif} onChange={maj("motif")}>{MOTIFS.map((m) => <option key={m}>{m}</option>)}</select>
            </label>
            <label>Personne ou service visité <small>(facultatif)</small><input value={infos.personne} onChange={maj("personne")} placeholder="Ex. : Secrétariat, M. le Directeur…" /></label>
            <label>Vous venez de la part de / entreprise <small>(facultatif)</small><input value={infos.provenance} onChange={maj("provenance")} /></label>
            <label className="vi-case">
              <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} />
              <span>J&#39;accepte que ma photo et ma pièce d&#39;identité soient enregistrées pour la sécurité du centre. Elles ne sont visibles que par le personnel habilité.</span>
            </label>
          </div>
          <div className="vi-boutons">
            <button type="button" className="vi-btn is-clair" onClick={() => setEtape("verso")} disabled={travail}><ArrowLeft size={18} /> Retour</button>
            <button type="button" className="vi-btn" onClick={inscrire} disabled={travail || !accord || !infos.nom || !infos.prenom || !infos.telephone || !infos.piece_numero}>
              {travail ? <><Loader2 size={18} className="spin" /> Envoi…</> : <><LogIn size={18} /> Valider mon arrivée</>}
            </button>
          </div>
        </section>
      )}

      {etape === "connu" && visiteur && (
        <section className="vi-carte vi-connu">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {visiteur.photo ? <img src={visiteur.photo} alt="" className="vi-portrait" /> : <UsersRound size={48} className="vi-ico" />}
          <h1>{visiteur.en_cours ? "Au revoir" : "Bon retour"}, {visiteur.prenom || visiteur.nom}</h1>
          {visiteur.bloque ? (
            <div className="vi-erreur"><CircleAlert size={18} /> Votre entrée doit être confirmée par l&#39;accueil : présentez-vous au gardien.</div>
          ) : visiteur.en_cours ? (
            <>
              <p>Vous êtes arrivé à <b>{heureLome(visiteur.en_cours.arrivee)}</b> ({dureeVisite(visiteur.en_cours.arrivee, null)} de visite).</p>
              <button type="button" className="vi-btn vi-btn-grand is-sortie" onClick={() => envoyer("sortie")} disabled={travail}>
                {travail ? <Loader2 size={20} className="spin" /> : <LogOut size={20} />} J&#39;enregistre ma sortie
              </button>
            </>
          ) : !porte ? (
            <p>Pour enregistrer une nouvelle arrivée, scannez le QR code affiché au portail du centre.</p>
          ) : (
            <>
              <p>{visiteur.nb_visites} visite(s) enregistrée(s). Indiquez le motif de votre visite d&#39;aujourd&#39;hui :</p>
              <div className="vi-form">
                <label>Motif de la visite<select value={infos.motif} onChange={maj("motif")}>{MOTIFS.map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Personne ou service visité <small>(facultatif)</small><input value={infos.personne} onChange={maj("personne")} /></label>
              </div>
              <button type="button" className="vi-btn vi-btn-grand" onClick={() => envoyer("arrivee")} disabled={travail}>
                {travail ? <Loader2 size={20} className="spin" /> : <LogIn size={20} />} J&#39;enregistre mon arrivée
              </button>
            </>
          )}
          <button type="button" className="vi-retour" onClick={oublier}><RotateCcw size={15} /> Ce n&#39;est pas moi / autre visiteur</button>
        </section>
      )}

      {etape === "envoi" && <p className="vi-attente"><Loader2 size={22} className="spin" /> Enregistrement de votre arrivée…</p>}

      {etape === "fiche" && visiteur && (
        <section className="vi-resultat">
          <div className={`vi-bandeau ${derniereAction === "sortie" ? "is-sortie" : ""}`}>
            <BadgeCheck size={26} />
            <div>
              <strong>{derniereAction === "sortie" ? "Sortie enregistrée" : "Arrivée enregistrée"}</strong>
              <span>{derniereAction === "sortie" ? "Merci de votre visite, à bientôt !" : "Bienvenue ! Présentez cet écran au gardien si on vous le demande."}</span>
            </div>
          </div>

          <article className="vi-fiche">
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-cefopexd.png" alt="CeFoPExD" />
              <div><strong>FICHE VISITEUR</strong><span>Centre de Formation Professionnelle d&#39;Excellence de Dévikinmé</span></div>
            </header>
            <div className="vi-fiche-corps">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {photoFiche ? <img src={photoFiche} alt="" className="vi-fiche-photo" /> : <div className="vi-fiche-photo" />}
              <dl>
                <dt>Visiteur</dt><dd><b>{nomComplet}</b></dd>
                <dt>Téléphone</dt><dd>{visiteur.telephone}</dd>
                <dt>Pièce</dt><dd>{pieceLabel(visiteur.piece_type)} · {pieceMasquee(visiteur.piece_numero)}</dd>
                {visiteur.derniere?.motif && <><dt>Motif</dt><dd>{visiteur.derniere.motif}{visiteur.derniere.personne_visitee ? ` · ${visiteur.derniere.personne_visitee}` : ""}</dd></>}
                {visiteur.derniere && <>
                  <dt>Date</dt><dd>{dateLome(visiteur.derniere.arrivee)}</dd>
                  <dt>Arrivée</dt><dd><b>{heureLome(visiteur.derniere.arrivee)}</b></dd>
                  <dt>Sortie</dt><dd>{visiteur.derniere.depart ? <><b>{heureLome(visiteur.derniere.depart)}</b> · {dureeVisite(visiteur.derniere.arrivee, visiteur.derniere.depart)}</> : "En cours de visite"}</dd>
                  <dt>N° de visite</dt><dd>V-{String(visiteur.derniere.numero).padStart(5, "0")}</dd>
                </>}
              </dl>
            </div>
            <footer>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {qrPerso && <img src={qrPerso} alt="QR code personnel" />}
              <p><b>Votre QR code personnel</b>À votre départ ou à votre prochaine visite, scannez le QR du portail avec ce téléphone, ou montrez ce QR code au gardien.</p>
            </footer>
          </article>

          <div className="vi-telecharger">
            <strong>Enregistrer ma fiche</strong>
            <TelechargerDocument cible=".vi-fiche" nom={`Fiche-visiteur-${(visiteur.nom || "CeFoPExD").replace(/\s+/g, "-")}`} titre="Télécharger" />
          </div>

          <div className="vi-boutons">
            {visiteur.en_cours && !pourAutrui && (
              <button type="button" className="vi-btn is-clair" onClick={() => setEtape("connu")}><LogOut size={18} /> Plus tard : j&#39;enregistre ma sortie ici</button>
            )}
            {(agent || pourAutrui) && (
              <button type="button" className="vi-btn" onClick={recommencer}><UserPlus size={18} /> Visiteur suivant <ArrowRight size={16} /></button>
            )}
          </div>
        </section>
      )}

      <footer className="vi-pied">CeFoPExD · Lomé, Togo · Vos données servent uniquement à la sécurité du centre.</footer>
    </div>
  );
}
