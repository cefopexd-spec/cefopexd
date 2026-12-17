"use client";

import { useState } from "react";
import { VideoTrack, useLocalParticipant, useMediaDeviceSelect, useRoomContext, useTrackVolume, type TrackReference } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Camera, LayoutGrid, Mic, Presentation, Volume2 } from "lucide-react";
import type { Bande, Disposition, Taille } from "./contexte";

function Choix({ kind, libelle, icone }: { kind: MediaDeviceKind; libelle: string; icone: React.ReactNode }) {
  const room = useRoomContext();
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({ kind, room, requestPermissions: kind !== "audiooutput" });
  if (kind === "audiooutput" && devices.length === 0) return null;
  return (
    <label className="lv-param">
      <span>{icone} {libelle}</span>
      <select value={activeDeviceId} onChange={(e) => setActiveMediaDevice(e.target.value)}>
        {devices.length === 0 && <option value="">Aucun appareil détecté</option>}
        {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${libelle} ${i + 1}`}</option>)}
      </select>
    </label>
  );
}

export type Affichage = { disposition: Disposition; bande: Bande; taille: Taille; sansVideo: boolean; miroir: boolean };

/* =============================================
   PARAMÈTRES : caméra (webcam, HDMI, OBS Virtual Camera), micro, haut-parleur,
   test du son, réduction du bruit, disposition de l'affichage
   ============================================= */
export default function PanneauParametres({ affichage, setAffichage, animateur = false, impose = false, imposer }: {
  affichage: Affichage; setAffichage: (a: Affichage) => void;
  animateur?: boolean; impose?: boolean; imposer?: (a: Affichage | null) => Promise<boolean>;
}) {
  const verrou = impose && !animateur;
  const { localParticipant, microphoneTrack, cameraTrack } = useLocalParticipant();
  const niveau = useTrackVolume(microphoneTrack ? ({ participant: localParticipant, publication: microphoneTrack, source: Track.Source.Microphone } as TrackReference) : undefined);
  const [bruit, setBruit] = useState(true);
  const camRef = cameraTrack ? ({ participant: localParticipant, publication: cameraTrack, source: Track.Source.Camera } as TrackReference) : null;

  const testerSon = () => {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 1.2);
    o.onended = () => ctx.close();
  };

  const changerBruit = async (oui: boolean) => {
    setBruit(oui);
    if (localParticipant.isMicrophoneEnabled) {
      await localParticipant.setMicrophoneEnabled(false);
      await localParticipant.setMicrophoneEnabled(true, { noiseSuppression: oui, echoCancellation: true, autoGainControl: oui });
    }
  };

  const maj = (p: Partial<Affichage>) => setAffichage({ ...affichage, ...p });

  return (
    <div className="lv-params">
      <section>
        <h3>Vidéo</h3>
        <div className={`lv-param-apercu ${affichage.miroir ? "is-miroir" : ""}`}>
          {camRef && !cameraTrack?.isMuted ? <VideoTrack trackRef={camRef} /> : <p>Caméra coupée</p>}
        </div>
        <Choix kind="videoinput" libelle="Caméra" icone={<Camera size={14} />} />
        <p className="lv-param-aide">Une carte de capture HDMI ou « OBS Virtual Camera » apparaît dans cette liste comme une webcam.</p>
        <label className="g-check"><input type="checkbox" checked={affichage.miroir} onChange={(e) => maj({ miroir: e.target.checked })} /> Effet miroir sur ma vidéo (pour moi seulement)</label>
      </section>

      <section>
        <h3>Son</h3>
        <Choix kind="audioinput" libelle="Micro" icone={<Mic size={14} />} />
        <div className="lv-param-niveau" aria-label="Niveau du micro"><i style={{ width: `${Math.min(100, Math.round(niveau * 250))}%` }} /></div>
        <p className="lv-param-aide">{microphoneTrack && !microphoneTrack.isMuted ? "Parlez : la barre doit bouger." : "Activez votre micro pour le tester."}</p>
        <label className="g-check"><input type="checkbox" checked={bruit} onChange={(e) => changerBruit(e.target.checked)} /> Réduction du bruit de fond</label>
        <Choix kind="audiooutput" libelle="Haut-parleur" icone={<Volume2 size={14} />} />
        <button type="button" className="lv-mini-btn" onClick={testerSon}><Volume2 size={13} /> Tester le haut-parleur</button>
      </section>

      <section>
        <h3>Affichage</h3>
        {animateur && imposer && (
          <div className={`lv-impose ${impose ? "is-on" : ""}`}>
            <label className="g-check">
              <input type="checkbox" checked={impose} onChange={(e) => imposer(e.target.checked ? affichage : null)} />
              <span><b>Appliquer mon affichage à tous les participants</b><small>{impose ? "Tout le monde voit la même disposition que vous ; chaque changement est appliqué à tous." : "Sinon, chacun choisit son affichage."}</small></span>
            </label>
          </div>
        )}
        {verrou && <p className="lv-param-aide">L&#39;organisateur a choisi l&#39;affichage pour tous les participants.</p>}
        <fieldset disabled={verrou} className="lv-affichage">
        <div className="lv-segment" role="group" aria-label="Disposition">
          <button type="button" className={affichage.disposition === "galerie" ? "is-on" : ""} onClick={() => maj({ disposition: "galerie" })}><LayoutGrid size={14} /> Tous en mosaïque</button>
          <button type="button" className={affichage.disposition === "intervenant" ? "is-on" : ""} onClick={() => maj({ disposition: "intervenant" })}><Presentation size={14} /> Intervenant en grand</button>
        </div>
        <label className="lv-param"><span>Position des autres (intervenant en grand)</span>
          <select value={affichage.bande} onChange={(e) => maj({ bande: e.target.value as Bande })}>
            <option value="bas">En bas</option><option value="haut">En haut</option><option value="gauche">À gauche</option><option value="droite">À droite</option>
          </select>
        </label>
        <label className="lv-param"><span>Taille des vignettes</span>
          <select value={affichage.taille} onChange={(e) => maj({ taille: e.target.value as Taille })}>
            <option value="petite">Miniatures</option><option value="moyenne">Moyennes</option><option value="grande">Grandes</option>
          </select>
        </label>
        </fieldset>
        <label className="g-check"><input type="checkbox" checked={affichage.sansVideo} onChange={(e) => maj({ sansVideo: e.target.checked })} /> Masquer les participants sans vidéo</label>
      </section>
    </div>
  );
}
