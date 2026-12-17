"use client";

import { useParticipantAttributes } from "@livekit/components-react";
import type { Participant } from "livekit-client";
import {
  BatteryCharging, BatteryMedium, Camera, FlipHorizontal2, Flashlight, Mic, MicOff, RotateCw, Video, VideoOff, Volume2, ZoomIn,
} from "lucide-react";
import { useSalle } from "./contexte";

/* =============================================
   RÉGIE D'UNE CAMÉRA TÉLÉPHONE (animateur)
   Le téléphone envoie son état (e_…), l'animateur envoie ses ordres ; tout s'applique en direct.
   ============================================= */
export default function RegieCamera({ p }: { p: Participant }) {
  const c = useSalle();
  const a: Record<string, string> = useParticipantAttributes({ participant: p }).attributes ?? {};
  const regler = (r: Record<string, string | number>) =>
    c.moderer("reglage_camera", p.identity, { valeur: JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]))) });

  if (!a.e_qualite) return <p className="lv-param-aide">Réglages à distance : disponibles quand le téléphone a la dernière version de la page caméra (rechargez-la).</p>;
  const son = a.e_son === "1", pause = a.e_pause === "1";
  const gain = Number(a.e_gain || 100), zoom = Number(a.e_zoom || 1), zmax = Math.min(10, Number(a.e_zmax || 4));
  const rotation = Number(a.e_rotation || 0);
  const batterie = a.e_batterie ? Number(a.e_batterie) : null;

  return (
    <div className="lv-regie">
      {batterie !== null && (
        <span className={`lv-regie-batterie ${batterie <= 20 && a.e_charge !== "1" ? "is-faible" : ""}`}>
          {a.e_charge === "1" ? <BatteryCharging size={13} /> : <BatteryMedium size={13} />} {batterie} %{batterie <= 20 && a.e_charge !== "1" ? " · à brancher" : ""}
        </span>
      )}
      <div className="lv-regie-boutons">
        <button type="button" className={son ? "is-on" : "is-off"} onClick={() => regler({ son: son ? 0 : 1 })} title={son ? "Couper le son" : "Activer le son"}>
          {son ? <Mic size={15} /> : <MicOff size={15} />}<span>{son ? "Son" : "Muet"}</span>
        </button>
        <button type="button" className={pause ? "is-off" : ""} onClick={() => regler({ pause: pause ? 0 : 1 })} title={pause ? "Reprendre l'image" : "Mettre l'image en pause"}>
          {pause ? <VideoOff size={15} /> : <Video size={15} />}<span>{pause ? "Pause" : "Image"}</span>
        </button>
        <button type="button" onClick={() => regler({ rotation: (rotation + 90) % 360 })} title="Tourner l'image de 90°">
          <RotateCw size={15} /><span>{rotation}°</span>
        </button>
        <button type="button" onClick={() => regler({ face: a.e_face === "user" ? "environment" : "user" })} title="Changer d'objectif (avant / arrière)">
          <Camera size={15} /><span>{a.e_face === "user" ? "Avant" : "Arrière"}</span>
        </button>
        <button type="button" className={a.e_miroir === "1" ? "is-on" : ""} onClick={() => regler({ miroir: a.e_miroir === "1" ? 0 : 1 })} title="Effet miroir">
          <FlipHorizontal2 size={15} /><span>Miroir</span>
        </button>
        {a.e_lampe !== "" && a.e_lampe !== undefined && (
          <button type="button" className={a.e_lampe === "1" ? "is-on" : ""} onClick={() => regler({ lampe: a.e_lampe === "1" ? 0 : 1 })} title="Lampe du téléphone">
            <Flashlight size={15} /><span>Lampe</span>
          </button>
        )}
      </div>
      <label className="lv-regie-curseur"><span><Volume2 size={13} /> Volume {gain} %</span>
        <input type="range" min={0} max={300} step={10} defaultValue={gain} key={`g${gain}`} disabled={!son}
          onPointerUp={(e) => regler({ gain: Number((e.target as HTMLInputElement).value) })}
          onKeyUp={(e) => regler({ gain: Number((e.target as HTMLInputElement).value) })} />
      </label>
      <label className="lv-regie-curseur"><span><ZoomIn size={13} /> Zoom {zoom.toFixed(1)}×</span>
        <input type="range" min={1} max={zmax} step={0.1} defaultValue={zoom} key={`z${zoom}`}
          onPointerUp={(e) => regler({ zoom: Number((e.target as HTMLInputElement).value).toFixed(1) })}
          onKeyUp={(e) => regler({ zoom: Number((e.target as HTMLInputElement).value).toFixed(1) })} />
      </label>
      <div className="lv-regie-selects">
        <select value={a.e_qualite} onChange={(e) => regler({ qualite: e.target.value })} aria-label="Qualité">
          <option value="540p">540p</option><option value="720p">720p HD</option><option value="1080p">1080p Full HD</option>
        </select>
        <select value={a.e_ips || "30"} onChange={(e) => regler({ ips: e.target.value })} aria-label="Images par seconde">
          <option value="30">30 i/s</option><option value="60">60 i/s</option>
        </select>
        <label className="g-check"><input type="checkbox" checked={a.e_bruit === "1"} onChange={(e) => regler({ bruit: e.target.checked ? 1 : 0 })} /> Anti-bruit</label>
      </div>
    </div>
  );
}
