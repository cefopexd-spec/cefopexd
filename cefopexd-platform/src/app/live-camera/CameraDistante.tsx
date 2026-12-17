"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LocalAudioTrack, LocalVideoTrack, Room, RoomEvent, Track, VideoPresets, type Participant, type TrackPublication } from "livekit-client";
import {
  BatteryCharging, BatteryMedium, Camera, FlipHorizontal2, Flashlight, FlashlightOff, Loader2, Mic, MicOff, Power, RefreshCw, RotateCw,
  SlidersHorizontal, Video, VideoOff, Volume2, ZoomIn,
} from "lucide-react";
import { LogoCefoLive } from "@/components/marques/Logos";
import { capacites, TraitementImage, TraitementSon, type Rotation } from "./moteur";

type Infos = { jeton: string; url: string; n: string; titre: string };
type Etat = "pret" | "connexion" | "direct" | "fin" | "erreur";
const QUALITES = { "540p": VideoPresets.h540, "720p": VideoPresets.h720, "1080p": VideoPresets.h1080 } as const;
type Qualite = keyof typeof QUALITES;

/* Tous les réglages de la caméra : modifiables sur le téléphone ou à distance par l'animateur */
export type Reglages = {
  face: "environment" | "user"; appareil: string; qualite: Qualite; ips: 30 | 60;
  rotation: Rotation; miroir: boolean; zoom: number; lampe: boolean; pause: boolean;
  son: boolean; gain: number; micro: string; bruit: boolean;
};
const DEFAUT: Reglages = {
  face: "environment", appareil: "", qualite: "720p", ips: 30, rotation: 0, miroir: false, zoom: 1, lampe: false, pause: false,
  son: false, gain: 100, micro: "", bruit: true,
};

/* Lecture du lien : …/live-camera#j=<jeton>&u=<serveur>&n=<emplacement>&t=<titre> */
function lireLien(): Infos | null {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const jeton = p.get("j"), url = p.get("u");
  return jeton && url ? { jeton, url, n: p.get("n") ?? "?", titre: p.get("t") ?? "" } : null;
}

/* Ordre reçu de l'animateur (attribut r_ordre posé par le serveur) → réglages */
function lireOrdre(texte: string): Partial<Reglages> {
  let brut: Record<string, string> = {};
  try { brut = JSON.parse(texte); } catch { return {}; }
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(brut)) a[`r_${k}`] = String(v);
  const o: Partial<Reglages> = {};
  if (a.r_son) o.son = a.r_son === "1";
  if (a.r_gain && !Number.isNaN(+a.r_gain)) o.gain = Math.max(0, Math.min(300, +a.r_gain));
  if (a.r_rotation && ["0", "90", "180", "270"].includes(a.r_rotation)) o.rotation = Number(a.r_rotation) as Rotation;
  if (a.r_face === "user" || a.r_face === "environment") { o.face = a.r_face; o.appareil = ""; }
  if (a.r_zoom && !Number.isNaN(+a.r_zoom)) o.zoom = Math.max(1, Math.min(10, +a.r_zoom));
  if (a.r_lampe) o.lampe = a.r_lampe === "1";
  if (a.r_pause) o.pause = a.r_pause === "1";
  if (a.r_miroir) o.miroir = a.r_miroir === "1";
  if (a.r_bruit) o.bruit = a.r_bruit === "1";
  if (a.r_qualite && a.r_qualite in QUALITES) o.qualite = a.r_qualite as Qualite;
  if (a.r_ips === "30" || a.r_ips === "60") o.ips = Number(a.r_ips) as 30 | 60;
  return o;
}

export default function CameraDistante() {
  const [infos, setInfos] = useState<Infos | null | undefined>(undefined);
  const [erreurLien, setErreurLien] = useState("");
  const [etat, setEtat] = useState<Etat>("pret");
  const [erreur, setErreur] = useState("");
  const [reg, setReg] = useState<Reglages>(DEFAUT);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [micros, setMicros] = useState<MediaDeviceInfo[]>([]);
  const [caps, setCaps] = useState<ReturnType<typeof capacites>>({ lampe: false });
  const [niveau, setNiveau] = useState(0);
  const [batterie, setBatterie] = useState<{ niveau: number; charge: boolean } | null>(null);
  const [avance, setAvance] = useState(false);
  const [pret, setPret] = useState(false);
  const [ordre, setOrdre] = useState("");

  const apercu = useRef<HTMLVideoElement>(null);
  const brute = useRef<MediaStreamTrack | null>(null);
  const image = useRef<TraitementImage | null>(null);
  const son = useRef<TraitementSon | null>(null);
  const videoLocale = useRef<LocalVideoTrack | null>(null);
  const audioLocale = useRef<LocalAudioTrack | null>(null);
  const salle = useRef<Room | null>(null);
  const veille = useRef<WakeLockSentinel | null>(null);
  const regRef = useRef(reg);
  useEffect(() => { regRef.current = reg; }, [reg]);

  const maj = useCallback((p: Partial<Reglages>) => setReg((r) => ({ ...r, ...p })), []);

  useEffect(() => {
    const i = lireLien();
    // Le jeton ne reste pas dans l'historique du navigateur
    if (i) history.replaceState(null, "", window.location.pathname);
    const code = new URLSearchParams(window.location.search).get("c");
    if (i || !code) { Promise.resolve().then(() => setInfos(i)); return; }
    // Lien court du QR code : on demande le jeton de cette caméra au serveur
    fetch(`/api/livekit/camera?c=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { jeton?: string; url?: string; n?: string; titre?: string; erreur?: string };
        if (!r.ok || !d.jeton || !d.url) throw new Error(d.erreur ?? "Lien de caméra invalide.");
        setInfos({ jeton: d.jeton, url: d.url, n: d.n ?? "?", titre: d.titre ?? "" });
      })
      .catch((e: Error) => { setErreurLien(e.message); setInfos(null); });
  }, []);

  /* ---------- IMAGE : la piste envoyée reste la même, seule sa source change ---------- */
  const brancherImage = useCallback(async () => {
    const r = regRef.current;
    const src = brute.current;
    if (!src) return;
    if (!image.current) image.current = new TraitementImage();
    const zoomNatif = !!capacites(src).zoom;
    const sortie = image.current.appliquer(src, { rotation: r.rotation, miroir: r.miroir, zoom: r.zoom, ips: r.ips }, zoomNatif);
    // Aperçu : exactement l'image envoyée
    if (apercu.current && (apercu.current.srcObject as MediaStream | null)?.getVideoTracks()[0] !== sortie) {
      apercu.current.srcObject = new MediaStream([sortie]);
      apercu.current.play().catch(() => {});
    }
    const publiee = !!salle.current?.localParticipant.getTrackPublication(Track.Source.Camera);
    if (!videoLocale.current || !publiee) {
      // Pas encore dans la salle : la piste est simplement recréée
      videoLocale.current = new LocalVideoTrack(sortie, undefined, true);
      if (regRef.current.pause) await videoLocale.current.mute();
    } else if (videoLocale.current.mediaStreamTrack !== sortie) {
      // En direct : la source est remplacée sans couper l'image dans la salle
      await videoLocale.current.replaceTrack(sortie, true).catch(() => {});
    }
  }, []);

  /* Ouvre (ou rouvre) la caméra du téléphone */
  const ouvrirCamera = useCallback(async () => {
    const r = regRef.current;
    try {
      const q = QUALITES[r.qualite].resolution;
      const flux = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(r.appareil ? { deviceId: { exact: r.appareil } } : { facingMode: { ideal: r.face } }),
          width: { ideal: q.width }, height: { ideal: q.height }, frameRate: { ideal: r.ips },
        },
      });
      const ancienne = brute.current;
      brute.current = flux.getVideoTracks()[0];
      const c = capacites(brute.current);
      setCaps(c);
      if (c.zoom && r.zoom > 1) await brute.current.applyConstraints({ advanced: [{ zoom: Math.min(c.zoom.max, r.zoom) } as MediaTrackConstraintSet] }).catch(() => {});
      if (c.lampe && r.lampe) await brute.current.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] }).catch(() => {});
      await brancherImage();
      ancienne?.stop();
      const liste = await navigator.mediaDevices.enumerateDevices();
      setCameras(liste.filter((d) => d.kind === "videoinput"));
      setMicros(liste.filter((d) => d.kind === "audioinput"));
      setPret(true);
      setErreur("");
    } catch (e) {
      setErreur(e instanceof Error && /Permission|NotAllowed/i.test(e.name + e.message)
        ? "Autorisez l'accès à la caméra dans le navigateur, puis réessayez."
        : "Caméra indisponible sur cet appareil (ou réglage non pris en charge).");
    }
  }, [brancherImage]);

  // Caméra, qualité ou cadence changées : on rouvre la caméra
  useEffect(() => {
    if (!infos) return;
    void Promise.resolve().then(ouvrirCamera);
  }, [infos, reg.face, reg.appareil, reg.qualite, reg.ips, ouvrirCamera]);

  // Rotation, miroir, zoom : appliqués sans couper l'image
  useEffect(() => {
    const src = brute.current;
    if (!src) return;
    const c = capacites(src);
    if (c.zoom) void src.applyConstraints({ advanced: [{ zoom: Math.max(c.zoom.min, Math.min(c.zoom.max, reg.zoom)) } as MediaTrackConstraintSet] }).catch(() => {});
    void brancherImage();
  }, [reg.rotation, reg.miroir, reg.zoom, brancherImage]);

  // Lampe (torche) du téléphone
  useEffect(() => {
    const src = brute.current;
    if (src && capacites(src).lampe) void src.applyConstraints({ advanced: [{ torch: reg.lampe } as MediaTrackConstraintSet] }).catch(() => {});
  }, [reg.lampe]);

  // Pause de l'image
  useEffect(() => {
    const v = videoLocale.current;
    if (!v) return;
    void (reg.pause ? v.mute() : v.unmute());
  }, [reg.pause]);

  /* ---------- SON ---------- */
  const preparerSon = useCallback(async () => {
    const r = regRef.current;
    if (!son.current) son.current = new TraitementSon();
    await son.current.micro({ appareil: r.micro || undefined, bruit: r.bruit });
    son.current.volume(r.gain);
    if (!audioLocale.current) audioLocale.current = new LocalAudioTrack(son.current.sortie, undefined, true);
  }, []);

  const appliquerSon = useCallback(async () => {
    const r = regRef.current;
    const room = salle.current;
    try {
      if (r.son) {
        if (!son.current) await preparerSon();
        await son.current?.reprendre();
        const a = audioLocale.current!;
        if (room && !room.localParticipant.getTrackPublication(Track.Source.Microphone)) {
          await room.localParticipant.publishTrack(a, { source: Track.Source.Microphone, dtx: false, red: true });
        }
        if (a.isMuted) await a.unmute();
      } else if (audioLocale.current && !audioLocale.current.isMuted) {
        await audioLocale.current.mute();
      }
    } catch {
      setErreur("Micro indisponible : autorisez le micro dans le navigateur.");
      maj({ son: false });
    }
  }, [preparerSon, maj]);

  useEffect(() => { void Promise.resolve().then(appliquerSon); }, [reg.son, appliquerSon]);
  useEffect(() => { son.current?.volume(reg.gain); }, [reg.gain]);
  useEffect(() => {
    if (son.current) void son.current.micro({ appareil: reg.micro || undefined, bruit: reg.bruit }).catch(() => setErreur("Ce micro est indisponible."));
  }, [reg.micro, reg.bruit]);

  // Niveau du son (vumètre)
  useEffect(() => {
    if (!reg.son) return;
    let id = 0, dernier = 0;
    const tour = (t: number) => {
      id = requestAnimationFrame(tour);
      if (t - dernier < 100) return;
      dernier = t;
      setNiveau(son.current?.niveau() ?? 0);
    };
    id = requestAnimationFrame(tour);
    return () => { cancelAnimationFrame(id); setNiveau(0); };
  }, [reg.son]);

  // Batterie (Android)
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener: (t: string, f: () => void) => void }> };
    nav.getBattery?.().then((b) => {
      const lire = () => setBatterie({ niveau: Math.round(b.level * 100), charge: b.charging });
      lire();
      b.addEventListener("levelchange", lire);
      b.addEventListener("chargingchange", lire);
    }).catch(() => {});
  }, []);

  /* ---------- ÉTAT ENVOYÉ À LA SALLE (l'animateur voit et pilote ces réglages) ---------- */
  useEffect(() => {
    const room = salle.current;
    if (etat !== "direct" || !room) return;
    const t = window.setTimeout(() => {
      room.localParticipant.setAttributes({
        e_son: reg.son ? "1" : "0", e_gain: String(reg.gain), e_rotation: String(reg.rotation), e_face: reg.face,
        e_zoom: String(reg.zoom), e_zmax: String(caps.zoom?.max ?? 4), e_lampe: caps.lampe ? (reg.lampe ? "1" : "0") : "",
        e_pause: reg.pause ? "1" : "0", e_miroir: reg.miroir ? "1" : "0", e_bruit: reg.bruit ? "1" : "0",
        e_qualite: reg.qualite, e_ips: String(reg.ips),
        e_batterie: batterie ? String(batterie.niveau) : "", e_charge: batterie?.charge ? "1" : "0",
      }).catch(() => {});
    }, 300);
    return () => window.clearTimeout(t);
  }, [etat, reg, caps, batterie]);

  /* ---------- CONNEXION ---------- */
  const garderEveille = async () => {
    try { veille.current = await navigator.wakeLock?.request("screen"); } catch { /* non pris en charge */ }
  };
  useEffect(() => {
    const revenir = () => { if (document.visibilityState === "visible" && etat === "direct") void garderEveille(); };
    document.addEventListener("visibilitychange", revenir);
    return () => document.removeEventListener("visibilitychange", revenir);
  }, [etat]);

  const publierVideo = async (room: Room) => {
    const r = regRef.current;
    const enc = QUALITES[r.qualite].encoding;
    await room.localParticipant.publishTrack(videoLocale.current!, {
      source: Track.Source.Camera, simulcast: true,
      videoEncoding: { maxBitrate: r.ips === 60 ? Math.round(enc.maxBitrate * 1.5) : enc.maxBitrate, maxFramerate: r.ips },
    });
  };

  const demarrer = async () => {
    if (!infos || !videoLocale.current) return;
    setEtat("connexion");
    try {
      // Le son se prépare pendant le geste de l'utilisateur (obligatoire sur iPhone)
      if (regRef.current.son) await preparerSon();
      const room = new Room({ adaptiveStream: false, dynacast: true });
      room.on(RoomEvent.Disconnected, () => { setEtat((e) => (e === "erreur" ? e : "fin")); veille.current?.release().catch(() => {}); });
      // Ordres de l'animateur
      room.on(RoomEvent.ParticipantAttributesChanged, (changes: Record<string, string>, p: Participant) => {
        if (p !== room.localParticipant || !changes.r_ordre) return;
        const o = lireOrdre(changes.r_ordre);
        maj(o);
        setOrdre("Réglage modifié par l'animateur");
        window.setTimeout(() => setOrdre(""), 2500);
      });
      // Micro ou image coupés depuis la salle
      room.on(RoomEvent.TrackMuted, (pub: TrackPublication, p: Participant) => {
        if (p !== room.localParticipant) return;
        if (pub.source === Track.Source.Microphone && regRef.current.son) maj({ son: false });
        if (pub.source === Track.Source.Camera && !regRef.current.pause) maj({ pause: true });
      });
      await room.connect(infos.url, infos.jeton);
      salle.current = room;
      await publierVideo(room);
      if (regRef.current.son) await appliquerSon();
      await garderEveille();
      setEtat("direct");
    } catch (e) {
      setErreur(e instanceof Error ? (/token|expired|401/i.test(e.message) ? "Ce lien de caméra a expiré : demandez un nouveau QR code à l'animateur." : e.message) : "Connexion impossible.");
      setEtat("erreur");
    }
  };

  // Qualité ou cadence changées en direct : on republie avec le bon débit
  const qualitePubliee = useRef("");
  useEffect(() => {
    const room = salle.current;
    const cle = `${reg.qualite}-${reg.ips}`;
    if (etat !== "direct" || !room || !videoLocale.current) { qualitePubliee.current = cle; return; }
    if (qualitePubliee.current === cle) return;
    qualitePubliee.current = cle;
    void (async () => {
      await room.localParticipant.unpublishTrack(videoLocale.current!, false).catch(() => {});
      await publierVideo(room).catch(() => {});
    })();
  }, [reg.qualite, reg.ips, etat]);

  const arreter = async () => {
    await salle.current?.disconnect();
    salle.current = null;
    setEtat("fin");
  };

  useEffect(() => () => {
    void salle.current?.disconnect();
    brute.current?.stop();
    image.current?.fermer();
    son.current?.fermer();
  }, []);

  if (infos === undefined) return <div className="lc-page"><Loader2 className="spin" size={32} /></div>;
  if (infos === null) {
    return (
      <div className="lc-page">
        <div className="lc-carte">
          <LogoCefoLive taille={56} />
          <h1>Caméra CeFoPExD Visio</h1>
          <p>{erreurLien ? `${erreurLien} ` : "Ce lien est incomplet. "}Dans la salle, l&#39;animateur ouvre « Caméras » et affiche le QR code : scannez-le avec l&#39;appareil photo du téléphone.</p>
        </div>
      </div>
    );
  }

  const zoomMax = caps.zoom?.max ? Math.min(10, caps.zoom.max) : 4;
  return (
    <div className="lc-page">
      <header className="lc-tete">
        <LogoCefoLive taille={30} />
        <div><strong>Caméra {infos.n}</strong><span>{infos.titre}</span></div>
        {batterie && (
          <span className={`lc-batterie ${batterie.niveau <= 20 && !batterie.charge ? "is-faible" : ""}`} title="Batterie">
            {batterie.charge ? <BatteryCharging size={15} /> : <BatteryMedium size={15} />} {batterie.niveau} %
          </span>
        )}
        {etat === "direct" && <em className="lc-direct">● EN DIRECT</em>}
      </header>

      <div className="lc-video">
        <video ref={apercu} playsInline muted autoPlay />
        {reg.pause && <div className="lc-voile"><VideoOff size={40} /> Image en pause</div>}
        {ordre && <div className="lc-ordre">{ordre}</div>}
        {reg.son && (
          <div className="lc-vumetre" aria-label="Niveau du son"><span style={{ width: `${Math.round(niveau * 100)}%` }} /></div>
        )}
      </div>

      {erreur && <p className="lc-erreur" role="alert">{erreur}</p>}

      {etat === "fin" ? (
        <div className="lc-actions">
          <p className="lc-info">Caméra déconnectée de la salle.</p>
          <button type="button" className="lc-btn is-principal" onClick={() => { setEtat("pret"); void ouvrirCamera(); }}><RefreshCw size={18} /> Reconnecter</button>
        </div>
      ) : (
        <>
          {/* Commandes principales */}
          <div className="lc-commandes">
            <button type="button" className="lc-cmd" onClick={() => maj({ appareil: "", face: reg.face === "user" ? "environment" : "user" })}><Camera size={20} /><span>{reg.face === "user" ? "Avant" : "Arrière"}</span></button>
            <button type="button" className="lc-cmd" onClick={() => maj({ rotation: (((reg.rotation + 90) % 360) as Rotation) })}><RotateCw size={20} /><span>Rotation {reg.rotation}°</span></button>
            <button type="button" className={`lc-cmd ${reg.son ? "is-on" : "is-off"}`} onClick={() => maj({ son: !reg.son })}>{reg.son ? <Mic size={20} /> : <MicOff size={20} />}<span>{reg.son ? "Son actif" : "Son coupé"}</span></button>
            <button type="button" className={`lc-cmd ${reg.pause ? "is-off" : ""}`} onClick={() => maj({ pause: !reg.pause })}>{reg.pause ? <VideoOff size={20} /> : <Video size={20} />}<span>{reg.pause ? "Reprendre" : "Pause image"}</span></button>
            {caps.lampe && <button type="button" className={`lc-cmd ${reg.lampe ? "is-on" : ""}`} onClick={() => maj({ lampe: !reg.lampe })}>{reg.lampe ? <Flashlight size={20} /> : <FlashlightOff size={20} />}<span>Lampe</span></button>}
            <button type="button" className={`lc-cmd ${reg.miroir ? "is-on" : ""}`} onClick={() => maj({ miroir: !reg.miroir })}><FlipHorizontal2 size={20} /><span>Miroir</span></button>
          </div>

          <div className="lc-curseurs">
            <label><span><ZoomIn size={15} /> Zoom {reg.zoom.toFixed(1)}×{caps.zoom ? "" : " (numérique)"}</span>
              <input type="range" min={1} max={zoomMax} step={0.1} value={reg.zoom} onChange={(e) => maj({ zoom: Number(e.target.value) })} />
            </label>
            <label><span><Volume2 size={15} /> Volume du son {reg.gain} %</span>
              <input type="range" min={0} max={300} step={5} value={reg.gain} onChange={(e) => maj({ gain: Number(e.target.value) })} disabled={!reg.son} />
            </label>
          </div>

          <button type="button" className="lc-plus" onClick={() => setAvance((a) => !a)} aria-expanded={avance}><SlidersHorizontal size={15} /> {avance ? "Masquer les réglages avancés" : "Réglages avancés : caméra, micro, qualité"}</button>
          {avance && (
            <div className="lc-reglages">
              {cameras.length > 1 && (
                <label><span>Objectif / caméra</span>
                  <select value={reg.appareil} onChange={(e) => maj({ appareil: e.target.value })}>
                    <option value="">{reg.face === "environment" ? "Arrière (automatique)" : "Avant (automatique)"}</option>
                    {cameras.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Caméra ${i + 1}`}</option>)}
                  </select>
                </label>
              )}
              <label><span>Qualité</span>
                <select value={reg.qualite} onChange={(e) => maj({ qualite: e.target.value as Qualite })}>
                  <option value="540p">Économique (540p)</option>
                  <option value="720p">HD (720p)</option>
                  <option value="1080p">Full HD (1080p)</option>
                </select>
              </label>
              <label><span>Images par seconde</span>
                <select value={reg.ips} onChange={(e) => maj({ ips: Number(e.target.value) as 30 | 60 })}>
                  <option value={30}>30 i/s (recommandé)</option>
                  <option value={60}>60 i/s (mouvements rapides)</option>
                </select>
              </label>
              <label><span>Micro</span>
                <select value={reg.micro} onChange={(e) => maj({ micro: e.target.value })}>
                  <option value="">Micro du téléphone</option>
                  {micros.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Micro ${i + 1}`}</option>)}
                </select>
              </label>
              <label className="lc-case"><input type="checkbox" checked={reg.bruit} onChange={(e) => maj({ bruit: e.target.checked })} /> Réduction du bruit et de l&#39;écho</label>
            </div>
          )}

          <div className="lc-actions">
            {etat === "direct" ? (
              <button type="button" className="lc-btn is-stop" onClick={arreter}><Power size={18} /> Arrêter la caméra</button>
            ) : (
              <button type="button" className="lc-btn is-principal" onClick={demarrer} disabled={etat === "connexion" || !pret}>
                {etat === "connexion" ? <Loader2 size={18} className="spin" /> : <Video size={18} />} Envoyer dans la salle
              </button>
            )}
          </div>
          <p className="lc-info">Posez le téléphone sur un support stable, branché sur le secteur. L&#39;écran reste allumé pendant la diffusion. L&#39;animateur peut aussi régler cette caméra depuis la salle.</p>
        </>
      )}
    </div>
  );
}
