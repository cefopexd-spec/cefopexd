"use client";

import { toCanvas } from "html-to-image";

/* =============================================
   EXPORT DES DOCUMENTS (navigateur) : PDF, JPEG ou PNG, en A4 ou A3
   Chaque élément de la page devient une feuille ; l'image est centrée sur la
   feuille, sans déformation. Le PDF est fabriqué ici (image JPEG par page).
   ============================================= */
export type FormatPapier = "A4" | "A3";
export type TypeFichier = "pdf" | "jpeg" | "png";

// Dimensions en points PDF (1 pt = 1/72 pouce) et en pixels (300 dpi, plafonné pour les téléphones)
const PAPIER: Record<FormatPapier, { pt: [number, number]; px: [number, number] }> = {
  A4: { pt: [595.28, 841.89], px: [2480, 3508] },
  A3: { pt: [841.89, 1190.55], px: [3508, 4961] },
};
const PIXELS_MAX = 16_000_000; // limite des canevas sur iPhone et iPad

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/* Feuille aux dimensions du papier, l'élément centré dedans */
async function feuille(el: HTMLElement, format: FormatPapier, paysage: boolean, fond: string) {
  let [L, H] = PAPIER[format].px;
  if (paysage) [L, H] = [H, L];
  const reduction = Math.min(1, Math.sqrt(PIXELS_MAX / (L * H)));
  L = Math.round(L * reduction); H = Math.round(H * reduction);

  const r = el.getBoundingClientRect();
  const largeur = Math.max(1, el.offsetWidth || r.width), hauteur = Math.max(1, el.offsetHeight || r.height);
  const echelle = Math.min(L / largeur, H / hauteur);
  const image = await toCanvas(el, {
    pixelRatio: echelle, backgroundColor: fond, cacheBust: true,
    width: largeur, height: hauteur,
    style: { margin: "0", transform: "none", boxShadow: "none" },
    filter: (n) => !(n instanceof HTMLElement && n.classList.contains("no-print")),
  });
  const c = document.createElement("canvas");
  c.width = L; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = fond; ctx.fillRect(0, 0, L, H);
  const k = Math.min(L / image.width, H / image.height);
  const w = image.width * k, h = image.height * k;
  ctx.drawImage(image, (L - w) / 2, (H - h) / 2, w, h);
  return c;
}

const blobDe = (c: HTMLCanvasElement, type: string, qualite?: number) =>
  new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("Image impossible."))), type, qualite));

/* PDF minimal : une image JPEG pleine page par feuille */
async function pdfDe(pages: HTMLCanvasElement[], format: FormatPapier, paysages: boolean[]) {
  const enc = new TextEncoder();
  const morceaux: (Uint8Array | string)[] = [];
  const positions: number[] = [];
  let taille = 0;
  const ecrire = (x: Uint8Array | string) => { morceaux.push(x); taille += typeof x === "string" ? enc.encode(x).length : x.length; };
  const objet = (n: number) => { positions[n] = taille; ecrire(`${n} 0 obj\n`); };

  ecrire("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length;
  // 1 : catalogue, 2 : pages, puis pour chaque feuille : page, contenu, image
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  objet(1); ecrire("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objet(2); ecrire(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);
  for (let i = 0; i < n; i++) {
    let [W, H] = PAPIER[format].pt;
    if (paysages[i]) [W, H] = [H, W];
    const jpeg = new Uint8Array(await (await blobDe(pages[i], "image/jpeg", 0.92)).arrayBuffer());
    const p = 3 + i * 3, contenu = p + 1, img = p + 2;
    const flux = `q ${W.toFixed(2)} 0 0 ${H.toFixed(2)} 0 0 cm /Im0 Do Q`;
    objet(p); ecrire(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${contenu} 0 R >>\nendobj\n`);
    objet(contenu); ecrire(`<< /Length ${flux.length} >>\nstream\n${flux}\nendstream\nendobj\n`);
    objet(img); ecrire(`<< /Type /XObject /Subtype /Image /Width ${pages[i].width} /Height ${pages[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    ecrire(jpeg); ecrire("\nendstream\nendobj\n");
  }
  const total = 3 + n * 3;
  const xref = taille;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) table += `${String(positions[i]).padStart(10, "0")} 00000 n \n`;
  ecrire(table);
  ecrire(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(morceaux.map((m) => (typeof m === "string" ? enc.encode(m) : m)) as BlobPart[], { type: "application/pdf" });
}

type Fichier = { nom: string; blob: Blob };

type FenetreFichiers = Window & {
  showSaveFilePicker?: (o: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: (o?: { mode?: "readwrite" }) => Promise<FileSystemDirectoryHandle>;
};

/* Enregistrement : l'ordinateur propose de choisir le dossier (Chrome, Edge) ; sinon dossier Téléchargements */
async function enregistrer(fichiers: Fichier[]) {
  const w = window as FenetreFichiers;
  try {
    if (fichiers.length === 1 && w.showSaveFilePicker) {
      const f = fichiers[0];
      const ext = f.nom.split(".").pop()!;
      const h = await w.showSaveFilePicker({ suggestedName: f.nom, types: [{ description: ext.toUpperCase(), accept: { [f.blob.type]: [`.${ext}`] } }] });
      const s = await h.createWritable(); await s.write(f.blob); await s.close();
      return "dossier";
    }
    if (fichiers.length > 1 && w.showDirectoryPicker) {
      const d = await w.showDirectoryPicker({ mode: "readwrite" });
      for (const f of fichiers) {
        const h = await d.getFileHandle(f.nom, { create: true });
        const s = await h.createWritable(); await s.write(f.blob); await s.close();
      }
      return "dossier";
    }
  } catch (e) {
    if ((e as DOMException)?.name === "AbortError") return "annule";
  }
  for (const f of fichiers) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f.blob);
    a.download = f.nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    await pause(350);
  }
  return "telechargements";
}

export async function exporterDocuments(elements: HTMLElement[], opts: {
  nom: string; format: FormatPapier; type: TypeFichier; fond?: string; paysage?: (el: HTMLElement) => boolean;
}) {
  if (!elements.length) throw new Error("Aucun document à exporter sur cette page.");
  await document.fonts?.ready;
  const fond = opts.fond ?? "#FFFFFF";
  const paysages = elements.map((el) => opts.paysage?.(el) ?? false);
  const pages: HTMLCanvasElement[] = [];
  for (let i = 0; i < elements.length; i++) pages.push(await feuille(elements[i], opts.format, paysages[i], fond));

  const base = `${opts.nom}-${opts.format}`;
  let fichiers: Fichier[];
  if (opts.type === "pdf") fichiers = [{ nom: `${base}.pdf`, blob: await pdfDe(pages, opts.format, paysages) }];
  else {
    const mime = opts.type === "png" ? "image/png" : "image/jpeg";
    const ext = opts.type === "png" ? "png" : "jpg";
    fichiers = [];
    for (let i = 0; i < pages.length; i++) {
      fichiers.push({ nom: pages.length > 1 ? `${base}-${String(i + 1).padStart(2, "0")}.${ext}` : `${base}.${ext}`, blob: await blobDe(pages[i], mime, 0.95) });
    }
  }
  return enregistrer(fichiers);
}
