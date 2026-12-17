"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, createLocalVideoTrack, createLocalAudioTrack, type LocalVideoTrack, type LocalAudioTrack, VideoPresets } from "livekit-client";
import { Camera, Loader2, Mic, MicOff, Power, RefreshCw, Video, VideoOff } from "lucide-react";
import { LogoCefoLive } from "@/components/marques/Logos";

type Infos = { jeton: string; url: string; n: string; titre: string };
type Etat = "pret" | "connexion" | "direct" | "fin" | "erreur";
const QUALITES = { "720p": VideoPresets.h720, "1080p": VideoPresets.h1080, "540p": VideoPresets.h540 } as const;

/* Lecture du lien : …/live-camera#j=<jeton>&u=<serveur>&n=<emplacement>&t=<titre> */
function lireLien(): Infos | null {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const jeton = p.get("j"), url = p.get("u");
  return jeton && url ? { jeton, url, n: p.get("n") ?? "?", titre: p.get("t") ?? "" } : null;
}

export default function CameraDistante() {
  const [infos, setInfos] = useState<Infos | null | undefined>(undefined);
  const [etat, setEtat] = useState<Etat>("pret");
  const [erreur, setErreur] = useState("");
  const [appareils, setAppareils] = useState<MediaDeviceInfo[]>([]);
  const [appareil, setAppareil] = useState("");
  const [face, setFace] = useState<"environment" | "user">("environment");
  const [qualite, setQualite] = useState<keyof typeof QUALITES>("720p");
  const [son, setSon] = useState(false);
  const [videoCoupee, setVideoCoupee] = useState(false);
  const [pret, setPret] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const piste = useRef<LocalVideoTrack | null>(null);
  const micro = useRef<LocalAudioTrack | null>(null);
  const salle = useRef<Room | null>(null);
  const veille = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    const i = lireLien();
    // Le jeton ne reste pas dans l'historique du navigateur
    if (i) history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInfos(i);
  }, []);

  const options = useCallback(() => ({
    resolution: QUALITES[qualite].resolution,
    ...(appareil ? { deviceId: { exact: appareil } } : { facingMode: face }),
  }), [qualite, appareil, face]);

  /* Aperçu avant de passer en direct */
  const apercu = useCallback(async () => {
    try {
      piste.current?.stop();
      const t = await createLocalVideoTrack(options());
      piste.current = t;
      setPret(true);
      if (video.current) t.attach(video.current);
      const liste = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      setAppareils(liste);
      if (salle.current) {
        const ancienne = salle.current.localParticipant.getTrackPublication(Track.Source.Camera);
        if (ancienne?.track) await salle.current.localParticipant.unpublishTrack(ancienne.track as LocalVideoTrack, false);
        await salle.current.localParticipant.publishTrack(t, { source: Track.Source.Camera, simulcast: true, videoEncoding: QUALITES[qualite].encoding });
      }
      setErreur("");
    } catch (e) {
      setErreur(e instanceof Error && /Permission|NotAllowed/i.test(e.name + e.message)
        ? "Autorisez l'accès à la caméra dans le navigateur, puis réessayez."
        : "Caméra indisponible sur cet appareil.");
    }
  }, [options, qualite]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (infos) apercu();
  }, [infos, apercu]);

  const garderEveille = async () => {
    try { veille.current = await navigator.wakeLock?.request("screen"); } catch { /* non pris en charge */ }
  };

  const demarrer = async () => {
    if (!infos || !piste.current) return;
    setEtat("connexion");
    try {
      const r = new Room({ adaptiveStream: false, dynacast: true });
      r.on(RoomEvent.Disconnected, () => { setEtat((e) => (e === "erreur" ? e : "fin")); veille.current?.release().catch(() => {}); });
      await r.connect(infos.url, infos.jeton);
      salle.current = r;
      await r.localParticipant.publishTrack(piste.current, { source: Track.Source.Camera, simulcast: true, videoEncoding: QUALITES[qualite].encoding });
      if (son) {
        micro.current = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true });
        await r.localParticipant.publishTrack(micro.current, { source: Track.Source.Microphone });
      }
      await garderEveille();
      setEtat("direct");
    } catch (e) {
      setErreur(e instanceof Error ? (/token|expired|401/i.test(e.message) ? "Ce lien de caméra a expiré : demandez un nouveau QR code à l'animateur." : e.message) : "Connexion impossible.");
      setEtat("erreur");
    }
  };

  const basculerSon = async () => {
    const r = salle.current;
    if (!r) { setSon((s) => !s); return; }
    if (micro.current) {
      await r.localParticipant.unpublishTrack(micro.current);
      micro.current = null;
      setSon(false);
    } else {
      micro.current = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true });
      await r.localParticipant.publishTrack(micro.current, { source: Track.Source.Microphone });
      setSon(true);
    }
  };

  const basculerVideo = async () => {
    if (!piste.current) return;
    if (videoCoupee) await piste.current.unmute(); else await piste.current.mute();
    setVideoCoupee(!videoCoupee);
  };

  const arreter = async () => {
    await salle.current?.disconnect();
    piste.current?.stop();
    micro.current?.stop();
    setEtat("fin");
  };

  useEffect(() => () => { salle.current?.disconnect(); piste.current?.stop(); }, []);

  if (infos === undefined) return <div className="lc-page"><Loader2 className="spin" size={32} /></div>;
  if (infos === null) {
    return (
      <div className="lc-page">
        <div className="lc-carte">
          <LogoCefoLive taille={56} />
          <h1>Caméra CeFoPExD Live</h1>
          <p>Ce lien est incomplet. Dans la salle, l&#39;animateur ouvre « Caméras » et affiche le QR code : scannez-le avec l&#39;appareil photo du téléphone.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="lc-page">
      <header className="lc-tete">
        <LogoCefoLive taille={30} />
        <div><strong>Caméra {infos.n}</strong><span>{infos.titre}</span></div>
        {etat === "direct" && <em className="lc-direct">● EN DIRECT</em>}
      </header>

      <div className="lc-video">
        <video ref={video} playsInline muted autoPlay className={face === "user" && !appareil ? "is-miroir" : ""} />
        {videoCoupee && <div className="lc-voile"><VideoOff size={40} /> Image en pause</div>}
      </div>

      {erreur && <p className="lc-erreur" role="alert">{erreur}</p>}

      {etat === "fin" ? (
        <div className="lc-actions">
          <p className="lc-info">Caméra déconnectée de la salle.</p>
          <button type="button" className="lc-btn is-principal" onClick={() => { setEtat("pret"); apercu(); }}><RefreshCw size={18} /> Reconnecter</button>
        </div>
      ) : (
        <>
          <div className="lc-reglages">
            {appareils.length > 1 && (
              <label><span>Caméra</span>
                <select value={appareil} onChange={(e) => setAppareil(e.target.value)}>
                  <option value="">{face === "environment" ? "Arrière (automatique)" : "Avant (automatique)"}</option>
                  {appareils.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Caméra ${i + 1}`}</option>)}
                </select>
              </label>
            )}
            <label><span>Qualité</span>
              <select value={qualite} onChange={(e) => setQualite(e.target.value as keyof typeof QUALITES)}>
                <option value="540p">Économique (540p)</option>
                <option value="720p">HD (720p)</option>
                <option value="1080p">Full HD (1080p)</option>
              </select>
            </label>
          </div>
          <div className="lc-actions">
            <button type="button" className="lc-btn" onClick={() => { setAppareil(""); setFace((f) => (f === "user" ? "environment" : "user")); }}><Camera size={18} /> Retourner</button>
            <button type="button" className={`lc-btn ${son ? "is-on" : ""}`} onClick={basculerSon}>{son ? <Mic size={18} /> : <MicOff size={18} />} {son ? "Son envoyé" : "Sans son"}</button>
            {etat === "direct" ? (
              <>
                <button type="button" className="lc-btn" onClick={basculerVideo}>{videoCoupee ? <Video size={18} /> : <VideoOff size={18} />} {videoCoupee ? "Reprendre" : "Pause"}</button>
                <button type="button" className="lc-btn is-stop" onClick={arreter}><Power size={18} /> Arrêter</button>
              </>
            ) : (
              <button type="button" className="lc-btn is-principal" onClick={demarrer} disabled={etat === "connexion" || !pret}>
                {etat === "connexion" ? <Loader2 size={18} className="spin" /> : <Video size={18} />} Envoyer dans la salle
              </button>
            )}
          </div>
          <p className="lc-info">Posez le téléphone sur un support stable, branché sur le secteur. L&#39;écran reste allumé pendant la diffusion.</p>
        </>
      )}
    </div>
  );
}
