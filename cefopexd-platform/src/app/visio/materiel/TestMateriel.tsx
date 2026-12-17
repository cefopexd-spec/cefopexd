"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Mic, Play, Volume2, Wifi, XCircle } from "lucide-react";

type Appareils = { cameras: MediaDeviceInfo[]; micros: MediaDeviceInfo[] };
type Reseau = { ms: number; note: "bonne" | "moyenne" | "faible" } | null;

/* =============================================
   CEFOPEXD LIVE — TEST DU MATÉRIEL
   caméra (aperçu), micro (niveau), haut-parleur (son de test), connexion
   ============================================= */
export default function TestMateriel() {
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const [appareils, setAppareils] = useState<Appareils>({ cameras: [], micros: [] });
  const [camera, setCamera] = useState("");
  const [micro, setMicro] = useState("");
  const [niveau, setNiveau] = useState(0);
  const [erreur, setErreur] = useState("");
  const [demarre, setDemarre] = useState(false);
  const [reseau, setReseau] = useState<Reseau>(null);

  const arreter = useCallback(() => {
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  }, []);

  const demarrer = useCallback(async (cam = camera, mic = micro) => {
    setErreur("");
    arreter();
    try {
      const f = await navigator.mediaDevices.getUserMedia({
        video: cam ? { deviceId: { exact: cam } } : { width: 1280, height: 720 },
        audio: mic ? { deviceId: { exact: mic } } : true,
      });
      flux.current = f;
      if (video.current) video.current.srcObject = f;
      const liste = await navigator.mediaDevices.enumerateDevices();
      setAppareils({ cameras: liste.filter((d) => d.kind === "videoinput"), micros: liste.filter((d) => d.kind === "audioinput") });
      // Niveau du micro
      const ctx = new AudioContext();
      audioCtx.current = ctx;
      const analyse = ctx.createAnalyser();
      analyse.fftSize = 512;
      ctx.createMediaStreamSource(f).connect(analyse);
      const donnees = new Uint8Array(analyse.frequencyBinCount);
      const boucle = () => {
        if (audioCtx.current !== ctx) return;
        analyse.getByteTimeDomainData(donnees);
        let max = 0;
        for (const v of donnees) max = Math.max(max, Math.abs(v - 128));
        setNiveau(Math.min(100, Math.round((max / 128) * 160)));
        requestAnimationFrame(boucle);
      };
      boucle();
      setDemarre(true);
    } catch (e) {
      const nom = e instanceof DOMException ? e.name : "";
      setErreur(nom === "NotAllowedError"
        ? "Accès refusé : autorisez la caméra et le micro pour CeFoPExD Visio (icône à gauche de l'adresse, ou réglages de l'application)."
        : nom === "NotFoundError" ? "Aucune caméra ou aucun micro détecté sur cet appareil." : "Impossible d'accéder à la caméra ou au micro.");
    }
  }, [arreter, camera, micro]);

  useEffect(() => arreter, [arreter]);

  const sonDeTest = () => {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(660, ctx.currentTime);
    o.frequency.setValueAtTime(880, ctx.currentTime + 0.25);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.75);
    o.onended = () => ctx.close();
  };

  const testerReseau = async () => {
    setReseau(null);
    const mesures: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await fetch(`/api/sante?ping=${Date.now()}`, { cache: "no-store" }).catch(() => null);
      mesures.push(performance.now() - t0);
    }
    const ms = Math.round(Math.min(...mesures));
    setReseau({ ms, note: ms < 250 ? "bonne" : ms < 700 ? "moyenne" : "faible" });
  };

  return (
    <section className="lv-panneau lv-test">
      <h1><Camera size={22} /> Tester caméra et micro</h1>
      <p>Vérifiez votre matériel avant d&#39;entrer dans une réunion CeFoPExD Visio.</p>

      <div className="lv-test-video">
        <video ref={video} autoPlay playsInline muted />
        {!demarre && (
          <button type="button" className="lv-btn-principal" onClick={() => demarrer()}><Play size={18} /> Démarrer le test</button>
        )}
      </div>
      {erreur && <p className="form-error" role="alert"><XCircle size={16} /> {erreur}</p>}

      {demarre && (
        <div className="lv-test-reglages">
          <label className="lv-field"><span><Camera size={15} /> Caméra</span>
            <select value={camera} onChange={(e) => { setCamera(e.target.value); demarrer(e.target.value, micro); }}>
              <option value="">Par défaut</option>
              {appareils.cameras.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Caméra ${i + 1}`}</option>)}
            </select>
          </label>
          <label className="lv-field"><span><Mic size={15} /> Micro</span>
            <select value={micro} onChange={(e) => { setMicro(e.target.value); demarrer(camera, e.target.value); }}>
              <option value="">Par défaut</option>
              {appareils.micros.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Micro ${i + 1}`}</option>)}
            </select>
          </label>
          <div className="lv-vumetre" aria-label={`Niveau du micro : ${niveau} %`}>
            <span style={{ width: `${niveau}%` }} />
          </div>
          <small className="lv-vide">Parlez : la barre doit bouger.</small>
        </div>
      )}

      <div className="lv-test-outils">
        <button type="button" className="lv-btn-secondaire" onClick={sonDeTest}><Volume2 size={17} /> Son de test</button>
        <button type="button" className="lv-btn-secondaire" onClick={testerReseau}><Wifi size={17} /> Tester la connexion</button>
      </div>
      {reseau && (
        <p className={`lv-reseau is-${reseau.note}`}>
          {reseau.note === "faible" ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
          Connexion {reseau.note} ({reseau.ms} ms){reseau.note === "faible" ? " : coupez votre caméra pendant la réunion pour une meilleure qualité." : "."}
        </p>
      )}
    </section>
  );
}
