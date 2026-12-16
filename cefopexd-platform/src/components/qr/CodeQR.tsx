"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/* QR code dessiné dans le navigateur (SVG net à toutes les tailles) */
export default function CodeQR({ valeur, taille = 280, className, label }: { valeur: string; taille?: number; className?: string; label?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let actif = true;
    QRCode.toString(valeur, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#050B47", light: "#FFFFFF" } })
      .then((s) => actif && setSvg(s))
      .catch(() => actif && setSvg(""));
    return () => {
      actif = false;
    };
  }, [valeur]);
  return (
    <div
      className={className}
      style={{ width: taille, height: taille }}
      role="img"
      aria-label={label ?? "QR code"}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
