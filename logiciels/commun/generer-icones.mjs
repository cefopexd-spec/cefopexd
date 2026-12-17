/* =============================================
   ICÔNES DE CEFOLIVE (visioconférence du CeFoPExD)
   node logiciels/commun/generer-icones.mjs  (depuis le dossier CEFOPEXD)
   Produit les icônes du site, de Windows / Linux (Electron) et d'Android.
   ============================================= */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, "../..");
const require = createRequire(path.join(racine, "cefopexd-platform/package.json"));
const sharp = require("sharp");

const symbole = path.join(racine, "cefopexd-platform/public/logo-mark.png");
const sortie = path.join(ici, "marque");
const site = path.join(racine, "cefopexd-platform/public/live");

// Fond : dégradé bleu du logo. Pictogramme : caméra blanche portant le symbole du centre + point rouge « en direct »
const svg = (plein) => {
  const r = plein ? 0 : 230;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B22D6"/><stop offset="0.55" stop-color="#0B1C94"/><stop offset="1" stop-color="#050B47"/>
    </linearGradient>
    <filter id="o" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity="0.28"/></filter>
  </defs>
  <rect width="1024" height="1024" rx="${r}" fill="url(#g)"/>
  <rect x="0" y="${plein ? 980 : 0}" width="1024" height="${plein ? 44 : 0}" fill="none"/>
  <g transform="${plein ? "translate(102.4 102.4) scale(0.8)" : ""}">
    <g filter="url(#o)">
      <rect x="128" y="282" width="600" height="460" rx="120" fill="#ffffff"/>
      <path d="M742 452 L872 372 Q900 356 900 388 L900 636 Q900 668 872 652 L742 572 Z" fill="#ffffff" stroke="#ffffff" stroke-width="24" stroke-linejoin="round"/>
    </g>
    <circle cx="846" cy="228" r="74" fill="#F82303" stroke="#ffffff" stroke-width="20"/>
    <rect x="122" y="806" width="190" height="22" rx="11" fill="#22C003"/>
    <rect x="322" y="806" width="190" height="22" rx="11" fill="#F82303"/>
    <rect x="522" y="806" width="190" height="22" rx="11" fill="#FDA603"/>
  </g>
</svg>`;
};

async function icone(plein) {
  const fond = await sharp(Buffer.from(svg(plein))).png().toBuffer();
  const taille = plein ? 330 : 410;
  const marque = await sharp(symbole).resize(taille, taille, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  // centre de la caméra : x = 128 + 300 = 428, y = 282 + 230 = 512 (mis à l'échelle pour l'icône pleine)
  const cx = plein ? 102.4 + 428 * 0.8 : 428;
  const cy = plein ? 102.4 + 512 * 0.8 : 512;
  return sharp(fond).composite([{ input: marque, left: Math.round(cx - taille / 2), top: Math.round(cy - taille / 2) }]).png().toBuffer();
}

fs.mkdirSync(sortie, { recursive: true });
fs.mkdirSync(site, { recursive: true });
const normale = await icone(false);
const pleine = await icone(true);
const ecrire = async (buf, taille, fichier, dossiers) => {
  const png = await sharp(buf).resize(taille, taille).png().toBuffer();
  for (const d of dossiers) fs.writeFileSync(path.join(d, fichier), png);
};
await ecrire(normale, 1024, "cefolive-1024.png", [sortie]);
await ecrire(normale, 512, "cefolive-512.png", [sortie, site]);
await ecrire(normale, 256, "cefolive-256.png", [sortie]);
await ecrire(normale, 192, "cefolive-192.png", [sortie, site]);
await ecrire(normale, 64, "cefolive-64.png", [sortie, site]);
await ecrire(pleine, 1024, "cefolive-plein-1024.png", [sortie]);
await ecrire(pleine, 512, "cefolive-maskable-512.png", [sortie, site]);
await ecrire(pleine, 180, "cefolive-apple-180.png", [sortie, site]);
console.log("Icônes CeFoPExD Live générées :", sortie, "et", site);
