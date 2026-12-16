"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { CameraOff, SwitchCamera } from "lucide-react";

/* =============================================
   SCANNEUR DE QR CODE (caméra du téléphone ou de la borne)
   Utilise BarcodeDetector quand le navigateur le propose, sinon jsQR.
   ============================================= */
type Detecteur = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };

export default function ScanneurQR({
  onCode, actif = true, face = "environment", pause = 2500,
}: {
  onCode: (code: string) => void;
  actif?: boolean;
  face?: "environment" | "user";
  pause?: number;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const dernier = useRef<{ code: string; t: number }>({ code: "", t: 0 });
  const rappel = useRef(onCode);
  const [camera, setCamera] = useState<"environment" | "user">(face);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    rappel.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!actif) return;
    let flux: MediaStream | null = null;
    let minuteur = 0;
    let arrete = false;
    const Natif = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detecteur }).BarcodeDetector;
    const detecteur = Natif ? new Natif({ formats: ["qr_code"] }) : null;

    const signaler = (code: string) => {
      const now = Date.now();
      if (code === dernier.current.code && now - dernier.current.t < pause) return;
      dernier.current = { code, t: now };
      rappel.current(code);
    };

    const analyser = async () => {
      if (arrete) return;
      const v = video.current;
      const c = toile.current;
      if (v && c && v.readyState >= 2 && v.videoWidth) {
        try {
          if (detecteur) {
            const res = await detecteur.detect(v);
            if (res[0]?.rawValue) signaler(res[0].rawValue);
          } else {
            const l = Math.min(640, v.videoWidth);
            const h = Math.round((v.videoHeight / v.videoWidth) * l);
            c.width = l;
            c.height = h;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, l, h);
              const img = ctx.getImageData(0, 0, l, h);
              const r = jsQR(img.data, l, h, { inversionAttempts: "dontInvert" });
              if (r?.data) signaler(r.data);
            }
          }
        } catch {
          /* image illisible : on réessaie */
        }
      }
      minuteur = window.setTimeout(analyser, 220);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Caméra non disponible sur cet appareil.");
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: camera }, width: { ideal: 1280 } }, audio: false });
        if (arrete) return flux.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = flux;
          await video.current.play().catch(() => {});
        }
        setErreur("");
        analyser();
      } catch (e) {
        setErreur(e instanceof Error && e.name === "NotAllowedError"
          ? "Autorisez l'accès à la caméra pour scanner le QR code."
          : "Impossible d'ouvrir la caméra. Utilisez l'appareil photo de votre téléphone pour scanner le QR code.");
      }
    })();

    return () => {
      arrete = true;
      window.clearTimeout(minuteur);
      flux?.getTracks().forEach((t) => t.stop());
    };
  }, [actif, camera, pause]);

  return (
    <div className="qr-scan">
      {erreur ? (
        <div className="qr-scan-err"><CameraOff size={28} /><p>{erreur}</p></div>
      ) : (
        <>
          <video ref={video} playsInline muted className={camera === "user" ? "is-mirror" : ""} />
          <span className="qr-scan-frame" aria-hidden />
        </>
      )}
      <canvas ref={toile} hidden />
      <button type="button" className="qr-scan-switch" onClick={() => setCamera((c) => (c === "user" ? "environment" : "user"))} aria-label="Changer de caméra">
        <SwitchCamera size={18} />
      </button>
    </div>
  );
}
