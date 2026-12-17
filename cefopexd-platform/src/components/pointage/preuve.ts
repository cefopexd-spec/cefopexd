"use client";

import type { CarteMembre, ResultatLocal } from "@/lib/pointage-local";

/* =============================================
   PREUVE DE POINTAGE EN IMAGE (JPEG 1080 × 1350)
   En haut la carte du membre, au centre l'arrivée ou le départ avec l'heure et la date,
   en bas la référence enregistrée dans la base de gestion.
   Tout est dessiné sur le téléphone : fonctionne aussi sans Internet.
   ============================================= */
const charger = (src: string) => new Promise<HTMLImageElement | null>((ok) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => ok(null);
  i.src = src;
});

function arrondi(ctx: CanvasRenderingContext2D, x: number, y: number, l: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + l, y, x + l, y + h, r);
  ctx.arcTo(x + l, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + l, y, r);
  ctx.closePath();
}

function ajuster(ctx: CanvasRenderingContext2D, texte: string, largeur: number, taille: number, poids = 800) {
  let t = taille;
  do { ctx.font = `${poids} ${t}px Arial, sans-serif`; t -= 2; } while (ctx.measureText(texte).width > largeur && t > 18);
}

const dateLongue = (jour: string) =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function fabriquerPreuve(carte: CarteMembre, r: ResultatLocal, reference: string, enAttente: boolean): Promise<Blob | null> {
  const L = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = L; c.height = H;
  const ctx = c.getContext("2d")!;
  const jour = r.jour ?? new Date().toISOString().slice(0, 10);

  // Fond et bande aux couleurs du logo
  ctx.fillStyle = "#F4F6FD"; ctx.fillRect(0, 0, L, H);
  ["#22C003", "#F82303", "#0A1FE8", "#FDA603"].forEach((coul, i) => { ctx.fillStyle = coul; ctx.fillRect((L / 4) * i, 0, L / 4, 14); });

  // En-tête
  const g = ctx.createLinearGradient(0, 14, L, 230);
  g.addColorStop(0, "#0B22D6"); g.addColorStop(1, "#050B47");
  ctx.fillStyle = g; ctx.fillRect(0, 14, L, 216);
  const logo = await charger("/logo-cefopexd.png");
  ctx.fillStyle = "#FFFFFF"; arrondi(ctx, 48, 50, 300, 144, 22); ctx.fill();
  if (logo) { const h = 110, l = Math.min(270, (logo.width / logo.height) * h); ctx.drawImage(logo, 48 + (300 - l) / 2, 67, l, h); }
  ctx.fillStyle = "#FFFFFF"; ctx.textAlign = "left";
  ctx.font = "800 46px Arial, sans-serif"; ctx.fillText("Preuve de pointage", 384, 110);
  ctx.font = "500 28px Arial, sans-serif"; ctx.fillStyle = "#C9D1FF";
  ctx.fillText("Centre de Formation Professionnelle", 384, 152);
  ctx.fillText("d'Excellence de Dévikinmé", 384, 188);

  // Carte du membre
  ctx.fillStyle = "#FFFFFF"; ctx.shadowColor = "rgba(5,11,71,0.12)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  arrondi(ctx, 48, 270, L - 96, 300, 28); ctx.fill();
  ctx.shadowColor = "transparent";
  const px = 92, py = 314, pt = 212;
  ctx.save(); arrondi(ctx, px, py, pt, pt, 24); ctx.clip();
  const photo = carte.photo ? await charger(carte.photo) : null;
  if (photo) ctx.drawImage(photo, px, py, pt, pt);
  else {
    ctx.fillStyle = "#EEF1FF"; ctx.fillRect(px, py, pt, pt);
    ctx.fillStyle = "#0B22D6"; ctx.font = "800 96px Arial, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(carte.nom.split(" ").map((m) => m[0]).join("").slice(0, 2).toUpperCase() || "?", px + pt / 2, py + pt / 2 + 34);
  }
  ctx.restore();
  ctx.textAlign = "left";
  const tx = px + pt + 40, tl = L - 96 - (tx - 48) - 40;
  ctx.fillStyle = "#050B47"; ajuster(ctx, carte.nom || r.nom || "Membre", tl, 52); ctx.fillText(carte.nom || r.nom || "Membre", tx, 378);
  ctx.fillStyle = "#138800"; ajuster(ctx, carte.statut.toUpperCase(), tl, 30, 800); ctx.fillText(carte.statut.toUpperCase(), tx, 428);
  ctx.fillStyle = "#4A5275"; ajuster(ctx, carte.detail || "", tl, 30, 500); ctx.fillText(carte.detail || "", tx, 474);
  if (carte.matricule) { ctx.fillStyle = "#0B22D6"; ctx.font = "700 30px Arial, sans-serif"; ctx.fillText(`Matricule ${carte.matricule}`, tx, 520); }

  // Statut du pointage
  const depart = r.action === "depart" || (r.action === "deja" && r.type === "depart");
  const retard = r.action === "arrivee" && (r.retard_min ?? 0) > 0;
  const couleur = depart ? "#0B22D6" : retard ? "#D97706" : "#138800";
  ctx.fillStyle = couleur; arrondi(ctx, 48, 610, L - 96, 430, 28); ctx.fill();
  ctx.fillStyle = "#FFFFFF"; ctx.textAlign = "center";
  ctx.font = "800 44px Arial, sans-serif";
  ctx.fillText(r.action === "deja" ? "DÉJÀ ENREGISTRÉ" : depart ? "DÉPART" : "ARRIVÉE", L / 2, 690);
  ctx.font = "900 190px Arial, sans-serif"; ctx.fillText(r.heure, L / 2, 870);
  ctx.font = "600 40px Arial, sans-serif"; ctx.fillText(dateLongue(jour), L / 2, 940);
  ctx.font = "500 32px Arial, sans-serif";
  const detail = r.action === "depart"
    ? `Arrivée à ${r.arrivee ?? "—"} · présence de ${Math.floor((r.duree_min ?? 0) / 60)} h ${String((r.duree_min ?? 0) % 60).padStart(2, "0")}`
    : r.action === "arrivee"
      ? retard ? `En retard de ${r.retard_min} min (heure prévue ${r.heure_prevue})` : r.heure_prevue ? `À l'heure (heure prévue ${r.heure_prevue})` : "Arrivée enregistrée"
      : "Pointage déjà fait il y a moins de 3 minutes";
  ctx.fillText(detail, L / 2, 1000, L - 160);

  // Bandeau hors ligne
  let y = 1080;
  if (enAttente || r.hors_ligne) {
    ctx.fillStyle = enAttente ? "#FFF4DB" : "#E8F7E4"; arrondi(ctx, 48, y, L - 96, 96, 20); ctx.fill();
    ctx.fillStyle = enAttente ? "#8A5A00" : "#0E6A00"; ctx.font = "700 27px Arial, sans-serif";
    ctx.fillText(enAttente ? "Pointé sans Internet : gardé sur le téléphone," : "Pointé sans Internet, puis envoyé au centre", L / 2, y + 42);
    ctx.font = "500 26px Arial, sans-serif";
    ctx.fillText(enAttente ? "envoyé automatiquement au retour de la connexion" : "Enregistré dans la base de gestion du centre", L / 2, y + 78);
    y += 120;
  } else y += 20;

  // Pied : référence
  ctx.fillStyle = "#050B47"; ctx.font = "700 30px Arial, sans-serif";
  ctx.fillText(`Réf. ${reference}`, L / 2, Math.max(y + 30, 1250));
  ctx.fillStyle = "#6B7194"; ctx.font = "500 26px Arial, sans-serif";
  ctx.fillText("www.cefopexd.com · Pointage CeFoPExD", L / 2, Math.max(y + 72, 1295));

  return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
}
