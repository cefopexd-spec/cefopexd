"use client";

import { useState } from "react";
import QRCode from "qrcode";
import { ImageDown, Loader2 } from "lucide-react";

type Props = {
  cat: string; titre: string; sous: string; couleur: string; fonce: string; lien: string;
  etapes: string[]; mention: string; pied: string; fichier: string; logoCentre?: boolean; libelle: string;
};

const image = (src: string) => new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });

/* Lignes de texte centrées qui tiennent dans la largeur */
function texte(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, largeur: number, hauteur: number) {
  const mots = t.split(" ");
  let ligne = "";
  for (const m of mots) {
    const essai = ligne ? `${ligne} ${m}` : m;
    if (ctx.measureText(essai).width > largeur && ligne) { ctx.fillText(ligne, x, y); y += hauteur; ligne = m; } else ligne = essai;
  }
  if (ligne) ctx.fillText(ligne, x, y);
  return y + hauteur;
}

/* =============================================
   AFFICHE EN IMAGE JPEG (A4, 300 dpi) : à envoyer à l'imprimeur ou à imprimer en grand
   ============================================= */
export default function TelechargerAffiche({ titre, sous, couleur, fonce, lien, etapes, mention, pied, fichier, logoCentre, libelle }: Props) {
  const [charge, setCharge] = useState(false);

  const fabriquer = async () => {
    setCharge(true);
    try {
      const L = 2480, H = 3508;
      const c = document.createElement("canvas");
      c.width = L; c.height = H;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, L, H);
      // Cadre de couleur
      ctx.strokeStyle = couleur; ctx.lineWidth = 40; ctx.strokeRect(60, 60, L - 120, H - 120);
      // Logo
      const logo = await image("/logo-cefopexd.png");
      const lh = 300, lw = (logo.width / logo.height) * lh;
      ctx.drawImage(logo, (L - lw) / 2, 170, lw, lh);
      ctx.textAlign = "center"; ctx.fillStyle = "#33395C";
      ctx.font = "500 58px Arial, sans-serif";
      texte(ctx, "Centre de Formation Professionnelle d'Excellence de Dévikinmé", L / 2, 560, L - 400, 70);
      // Bandeau
      const g = ctx.createLinearGradient(0, 680, L, 980);
      g.addColorStop(0, couleur); g.addColorStop(1, fonce);
      ctx.fillStyle = g; ctx.fillRect(160, 680, L - 320, 330);
      ctx.fillStyle = "#FFFFFF"; ctx.font = "900 128px Arial, sans-serif";
      ctx.fillText(titre, L / 2, 860, L - 400);
      ctx.font = "500 62px Arial, sans-serif"; ctx.fillText(sous, L / 2, 960, L - 400);
      // QR code
      const qr = document.createElement("canvas");
      await QRCode.toCanvas(qr, lien, { width: 1500, margin: 0, errorCorrectionLevel: "H", color: { dark: fonce, light: "#FFFFFF" } });
      ctx.drawImage(qr, (L - 1500) / 2, 1110, 1500, 1500);
      if (logoCentre) {
        // Logo au centre du QR (la correction d'erreur « H » le permet)
        const cw = 420, cx = (L - cw) / 2, cy = 1110 + (1500 - cw) / 2;
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(cx - 24, cy - 24, cw + 48, cw + 48);
        const r = Math.min(cw / logo.width, cw / logo.height);
        ctx.drawImage(logo, cx + (cw - logo.width * r) / 2, cy + (cw - logo.height * r) / 2, logo.width * r, logo.height * r);
      }
      // Étapes
      ctx.fillStyle = "#10153A"; ctx.font = "700 66px Arial, sans-serif";
      let y = 2780;
      for (const e of etapes) {
        ctx.fillText(e, L / 2, y, L - 360); y += 100;
      }
      ctx.fillStyle = couleur; ctx.font = "900 72px Arial, sans-serif";
      ctx.fillText(mention.toUpperCase(), L / 2, 3200, L - 360);
      ctx.fillStyle = "#6B7194"; ctx.font = "500 48px Arial, sans-serif";
      ctx.fillText(pied, L / 2, 3320, L - 360);

      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.95));
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fichier;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } finally {
      setCharge(false);
    }
  };

  return (
    <button type="button" className="btn-hero-ghost btn-sm" onClick={fabriquer} disabled={charge}>
      {charge ? <Loader2 size={15} className="spin" /> : <ImageDown size={15} />} JPEG {libelle}
    </button>
  );
}
