/* =============================================
   ICÔNES ET ÉCRAN DE DÉMARRAGE ANDROID DE CEFOPEXD LIVE
   node logiciels/commun/icones-android.mjs <dossier res Android>
   ============================================= */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, "../..");
const require = createRequire(path.join(racine, "cefopexd-platform/package.json"));
const sharp = require("sharp");
const res = process.argv[2];
const marque = path.join(ici, "marque");
const symbole = path.join(racine, "cefopexd-platform/public/logo-mark.png");

// Pictogramme seul (fond transparent), centré dans la zone sûre de l'icône adaptative (66/108)
const glyphe = (echelle) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <g transform="translate(${512 - 512 * echelle} ${512 - 512 * echelle}) scale(${echelle})">
    <rect x="128" y="282" width="600" height="460" rx="120" fill="#fff"/>
    <path d="M742 452 L872 372 Q900 356 900 388 L900 636 Q900 668 872 652 L742 572 Z" fill="#fff" stroke="#fff" stroke-width="24" stroke-linejoin="round"/>
    <circle cx="846" cy="228" r="74" fill="#F82303" stroke="#fff" stroke-width="20"/>
  </g></svg>`;
async function premierPlan() {
  const e = 0.58;
  const fond = await sharp(Buffer.from(glyphe(e))).png().toBuffer();
  const t = Math.round(410 * e);
  const m = await sharp(symbole).resize(t, t).toBuffer();
  const cx = 512 - 512 * e + 428 * e, cy = 512 - 512 * e + 512 * e;
  return sharp(fond).composite([{ input: m, left: Math.round(cx - t / 2), top: Math.round(cy - t / 2) }]).png().toBuffer();
}

const densites = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const normale = fs.readFileSync(path.join(marque, "cefolive-1024.png"));
const pp = await premierPlan();
for (const [d, f] of Object.entries(densites)) {
  const dir = path.join(res, `mipmap-${d}`);
  fs.mkdirSync(dir, { recursive: true });
  const t = Math.round(48 * f);
  await sharp(normale).resize(t, t).png().toFile(path.join(dir, "ic_launcher.png"));
  const rond = Buffer.from(`<svg width="${t}" height="${t}"><circle cx="${t / 2}" cy="${t / 2}" r="${t / 2}" fill="#fff"/></svg>`);
  const plein = await sharp(path.join(marque, "cefolive-plein-1024.png")).resize(t, t).png().toBuffer();
  await sharp(plein).composite([{ input: rond, blend: "dest-in" }]).png().toFile(path.join(dir, "ic_launcher_round.png"));
  const tp = Math.round(108 * f);
  await sharp(pp).resize(tp, tp).png().toFile(path.join(dir, "ic_launcher_foreground.png"));
}
// Fond de l'icône adaptative : bleu profond du logo
fs.writeFileSync(path.join(res, "values", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B1C94</color>\n</resources>\n`);
// Écrans de démarrage : fond bleu encre + icône au centre
for (const dir of fs.readdirSync(res).filter((x) => x.startsWith("drawable"))) {
  const f = path.join(res, dir, "splash.png");
  if (!fs.existsSync(f)) continue;
  const { width, height } = await sharp(f).metadata();
  const t = Math.round(Math.min(width, height) * 0.28);
  const icone = await sharp(normale).resize(t, t).png().toBuffer();
  await sharp({ create: { width, height, channels: 4, background: "#070B2E" } })
    .composite([{ input: icone, left: Math.round((width - t) / 2), top: Math.round((height - t) / 2) }]).png().toFile(f + ".tmp");
  fs.renameSync(f + ".tmp", f);
}
console.log("Icônes Android et écrans de démarrage générés dans", res);
