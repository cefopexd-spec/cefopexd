"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FileImage, FileSpreadsheet, FileText, FolderOpen, Printer, Search, Settings2 } from "lucide-react";

/* =============================================
   REGISTRE DES INSCRITS : tableau filtrable, réglages d'impression, exports
   PDF (impression), Excel / Calc (.xls), CSV, PNG et JPEG (pages A4 dessinées)
   ============================================= */
export type LigneRegistre = {
  id: string; nom: string; prenom: string; categorie: string; poste: string; detail: string; matricule: string;
  email: string; telephone: string; statut: string; inscrit: string; valide: string; documents: number; dossier: string;
};
type Colonne = { cle: keyof LigneRegistre; label: string; largeur: number; parDefaut: boolean };

const COLONNES: Colonne[] = [
  { cle: "nom", label: "Nom", largeur: 1.3, parDefaut: true },
  { cle: "prenom", label: "Prénom(s)", largeur: 1.4, parDefaut: true },
  { cle: "poste", label: "Catégorie / poste", largeur: 1.5, parDefaut: true },
  { cle: "detail", label: "Filière, service ou activité", largeur: 1.7, parDefaut: true },
  { cle: "matricule", label: "Matricule", largeur: 0.9, parDefaut: true },
  { cle: "email", label: "E-mail", largeur: 1.9, parDefaut: true },
  { cle: "telephone", label: "Téléphone", largeur: 1.1, parDefaut: true },
  { cle: "statut", label: "Statut", largeur: 0.8, parDefaut: true },
  { cle: "inscrit", label: "Inscrit le", largeur: 0.9, parDefaut: true },
  { cle: "valide", label: "Validé le", largeur: 0.9, parDefaut: false },
  { cle: "documents", label: "Documents", largeur: 0.7, parDefaut: true },
];
const FORMATS = { A4: { l: 210, h: 297 }, A3: { l: 297, h: 420 }, Letter: { l: 216, h: 279 } } as const;

const echapper = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const telecharger = (blob: Blob, nom: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
const aujourdhui = () => new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric", timeZone: "Africa/Lome" });
const nomFichier = (titre: string) => `CeFoPExD-${titre.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}`;

export default function TableRegistre({ lignes, titre, peutModifier }: { lignes: LigneRegistre[]; titre: string; peutModifier: boolean }) {
  const [q, setQ] = useState("");
  const [tri, setTri] = useState<{ cle: keyof LigneRegistre; sens: 1 | -1 }>({ cle: "nom", sens: 1 });
  const [cols, setCols] = useState<Set<keyof LigneRegistre>>(() => new Set(COLONNES.filter((c) => c.parDefaut).map((c) => c.cle)));
  const [reglages, setReglages] = useState(false);
  const [orientation, setOrientation] = useState<"paysage" | "portrait">("paysage");
  const [format, setFormat] = useState<keyof typeof FORMATS>("A4");
  const [taille, setTaille] = useState(9);
  const [occupe, setOccupe] = useState("");

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = t ? lignes.filter((x) => Object.values(x).some((v) => String(v).toLowerCase().includes(t))) : lignes;
    return [...l].sort((a, b) => String(a[tri.cle]).localeCompare(String(b[tri.cle]), "fr", { numeric: true }) * tri.sens);
  }, [lignes, q, tri]);
  const colonnes = COLONNES.filter((c) => cols.has(c.cle));
  const basculer = (cle: keyof LigneRegistre) => setCols((s) => { const n = new Set(s); if (n.has(cle)) { if (n.size > 1) n.delete(cle); } else n.add(cle); return n; });
  const trier = (cle: keyof LigneRegistre) => setTri((t) => ({ cle, sens: t.cle === cle ? (t.sens === 1 ? -1 : 1) : 1 }));

  /* ---------- Impression et PDF : mise en page automatique ---------- */
  const imprimer = () => {
    const page = `${format} ${orientation === "paysage" ? "landscape" : "portrait"}`;
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(titre)}</title><style>
      @page { size: ${page}; margin: 12mm 10mm 14mm; }
      * { box-sizing: border-box; } body { font-family: Inter, Arial, sans-serif; color: #0E1433; margin: 0; font-size: ${taille}pt; }
      header { display: flex; align-items: center; gap: 14px; padding-bottom: 8px; border-bottom: 3px solid #0B22D6; margin-bottom: 10px; }
      header img { height: 34px; } header div { flex: 1; } h1 { margin: 0; font-size: ${taille + 6}pt; color: #050B47; }
      header small { color: #5B6280; } .liseré { height: 3px; background: linear-gradient(90deg,#22C003 0 30%,#F82303 30% 60%,#0A1FE8 60% 92%,#FDA603 92%); margin-bottom: 8px; }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; } thead { display: table-header-group; }
      th { background: #0B22D6; color: #fff; text-align: left; padding: 5px 6px; font-size: ${taille - 0.5}pt; }
      td { padding: 4px 6px; border-bottom: 1px solid #E3E7F1; vertical-align: top; overflow-wrap: anywhere; }
      tr:nth-child(even) td { background: #F4F6FC; } tr { page-break-inside: avoid; }
      footer { margin-top: 10px; font-size: ${taille - 1}pt; color: #5B6280; display: flex; justify-content: space-between; }
    </style></head><body>
      <header><img src="${location.origin}/logo-cefopexd.png" alt=""><div><h1>${echapper(titre)}</h1>
      <small>Centre de Formation Professionnelle d'Excellence de Dévikinmé · ${visibles.length} personne(s) · édité le ${aujourdhui()}</small></div></header>
      <div class="liseré"></div>
      <table><colgroup><col style="width:4%">${colonnes.map((c) => `<col style="width:${((c.largeur / colonnes.reduce((t, x) => t + x.largeur, 0)) * 96).toFixed(1)}%">`).join("")}</colgroup>
      <thead><tr><th>N°</th>${colonnes.map((c) => `<th>${echapper(c.label)}</th>`).join("")}</tr></thead>
      <tbody>${visibles.map((l, i) => `<tr><td>${i + 1}</td>${colonnes.map((c) => `<td>${echapper(l[c.cle])}</td>`).join("")}</tr>`).join("")}</tbody></table>
      <footer><span>Document interne — CeFoPExD</span><span>www.cefopexd.com</span></footer>
      <script>window.onload = () => { setTimeout(() => window.print(), 300); };<\/script>
    </body></html>`;
    const w = window.open("", "_blank");
    if (!w) { alert("Autorisez l'ouverture de fenêtres pour imprimer."); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  /* ---------- Excel / Calc (classeur .xls lisible par Excel, LibreOffice Calc, WPS) ---------- */
  const exporterExcel = () => {
    const cell = (v: unknown, s = "") => `<Cell${s}><Data ss:Type="${typeof v === "number" ? "Number" : "String"}">${echapper(v)}</Data></Cell>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="t"><Font ss:Bold="1" ss:Size="14" ss:Color="#050B47"/></Style><Style ss:ID="h"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0B22D6" ss:Pattern="Solid"/></Style></Styles>
<Worksheet ss:Name="${echapper(titre.slice(0, 30))}"><Table>
${["N°", ...colonnes.map((c) => c.label)].map((_, i) => `<Column ss:Width="${i === 0 ? 30 : 110}"/>`).join("")}
<Row>${cell(titre, ' ss:StyleID="t"')}</Row><Row>${cell(`CeFoPExD · ${visibles.length} personne(s) · ${aujourdhui()}`)}</Row><Row/>
<Row>${cell("N°", ' ss:StyleID="h"')}${colonnes.map((c) => cell(c.label, ' ss:StyleID="h"')).join("")}</Row>
${visibles.map((l, i) => `<Row>${cell(i + 1)}${colonnes.map((c) => cell(l[c.cle])).join("")}</Row>`).join("\n")}
</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><SplitHorizontal>4</SplitHorizontal><TopRowBottomPane>4</TopRowBottomPane></WorksheetOptions></Worksheet></Workbook>`;
    telecharger(new Blob([xml], { type: "application/vnd.ms-excel" }), `${nomFichier(titre)}.xls`);
  };
  const exporterCsv = () => {
    const c = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = ["N°", ...colonnes.map((x) => x.label)].map(c).join(";") + "\r\n"
      + visibles.map((l, i) => [i + 1, ...colonnes.map((x) => l[x.cle])].map(c).join(";")).join("\r\n");
    telecharger(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), `${nomFichier(titre)}.csv`);
  };

  /* ---------- Images PNG / JPEG : une image par page, au format choisi ---------- */
  const exporterImages = async (type: "image/png" | "image/jpeg") => {
    setOccupe(type === "image/png" ? "PNG" : "JPEG");
    try {
      const f = FORMATS[format];
      const [lmm, hmm] = orientation === "paysage" ? [f.h, f.l] : [f.l, f.h];
      const px = 150 / 25.4; // 150 points par pouce
      const W = Math.round(lmm * px), H = Math.round(hmm * px), M = Math.round(10 * px);
      const logo = await new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "/logo-cefopexd.png"; });
      const fs = Math.round(taille * 150 / 72);
      const ligneH = Math.round(fs * 1.9);
      const enteteH = Math.round(fs * 5.2);
      const parPage = Math.max(1, Math.floor((H - 2 * M - enteteH - ligneH - fs * 2) / ligneH));
      const totalL = colonnes.reduce((s, c) => s + c.largeur, 0) + 0.35;
      const largeurs = [0.35, ...colonnes.map((c) => c.largeur)].map((x) => (x / totalL) * (W - 2 * M));
      const pages = Math.max(1, Math.ceil(visibles.length / parPage));
      for (let p = 0; p < pages; p++) {
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d")!;
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
        if (logo) { const lh = fs * 2.6; ctx.drawImage(logo, M, M, (logo.naturalWidth / logo.naturalHeight) * lh, lh); }
        ctx.fillStyle = "#050B47"; ctx.font = `800 ${Math.round(fs * 1.5)}px Inter, Arial`; ctx.textAlign = "right";
        ctx.fillText(titre, W - M, M + fs * 1.4);
        ctx.fillStyle = "#5B6280"; ctx.font = `${fs}px Inter, Arial`;
        ctx.fillText(`${visibles.length} personne(s) · ${aujourdhui()} · page ${p + 1}/${pages}`, W - M, M + fs * 2.9);
        ctx.textAlign = "left";
        const couleurs = ["#22C003", "#F82303", "#0A1FE8", "#FDA603"], parts = [0.3, 0.3, 0.32, 0.08];
        let x0 = M;
        parts.forEach((r, i) => { ctx.fillStyle = couleurs[i]; ctx.fillRect(x0, M + enteteH - fs, (W - 2 * M) * r, 5); x0 += (W - 2 * M) * r; });
        let y = M + enteteH;
        const ecrire = (texte: string, x: number, l: number, yy: number) => {
          let t = texte;
          while (t.length > 1 && ctx.measureText(t).width > l - 10) t = t.slice(0, -2) + "…";
          ctx.fillText(t, x + 6, yy);
        };
        ctx.fillStyle = "#0B22D6"; ctx.fillRect(M, y, W - 2 * M, ligneH);
        ctx.fillStyle = "#fff"; ctx.font = `700 ${fs}px Inter, Arial`;
        let x = M;
        ["N°", ...colonnes.map((c) => c.label)].forEach((lab, i) => { ecrire(lab, x, largeurs[i], y + ligneH * 0.65); x += largeurs[i]; });
        y += ligneH;
        ctx.font = `${fs}px Inter, Arial`;
        visibles.slice(p * parPage, (p + 1) * parPage).forEach((l, j) => {
          if (j % 2) { ctx.fillStyle = "#F4F6FC"; ctx.fillRect(M, y, W - 2 * M, ligneH); }
          ctx.fillStyle = "#0E1433";
          x = M;
          [String(p * parPage + j + 1), ...colonnes.map((c) => String(l[c.cle] ?? ""))].forEach((v, i) => { ecrire(v, x, largeurs[i], y + ligneH * 0.65); x += largeurs[i]; });
          ctx.strokeStyle = "#E3E7F1"; ctx.beginPath(); ctx.moveTo(M, y + ligneH); ctx.lineTo(W - M, y + ligneH); ctx.stroke();
          y += ligneH;
        });
        ctx.fillStyle = "#5B6280"; ctx.font = `${Math.round(fs * 0.85)}px Inter, Arial`;
        ctx.fillText("Document interne — CeFoPExD · www.cefopexd.com", M, H - M / 2);
        const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, type, 0.92));
        if (blob) telecharger(blob, `${nomFichier(titre)}${pages > 1 ? `-page-${p + 1}` : ""}.${type === "image/png" ? "png" : "jpg"}`);
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      setOccupe("");
    }
  };

  return (
    <div className="rg-zone">
      <div className="rg-outils">
        <label className="rg-recherche"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom, un e-mail, un matricule, une filière…" /></label>
        <span className="rg-compte">{visibles.length} / {lignes.length}</span>
        <div className="rg-exports">
          <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setReglages((r) => !r)} aria-expanded={reglages}><Settings2 size={15} /> Réglages</button>
          <button type="button" className="btn-hero-primary btn-sm" onClick={imprimer}><Printer size={15} /> Imprimer / PDF</button>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={exporterExcel}><FileSpreadsheet size={15} /> Excel / Calc</button>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={exporterCsv}><FileText size={15} /> CSV</button>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={() => exporterImages("image/png")} disabled={!!occupe}><FileImage size={15} /> {occupe === "PNG" ? "Création…" : "PNG"}</button>
          <button type="button" className="btn-hero-ghost btn-sm" onClick={() => exporterImages("image/jpeg")} disabled={!!occupe}><FileImage size={15} /> {occupe === "JPEG" ? "Création…" : "JPEG"}</button>
        </div>
      </div>

      {reglages && (
        <div className="g-card rg-reglages">
          <div className="rg-reglages-grille">
            <label className="field"><span>Format du papier</span>
              <select value={format} onChange={(e) => setFormat(e.target.value as keyof typeof FORMATS)}><option value="A4">A4</option><option value="A3">A3</option><option value="Letter">Lettre US</option></select>
            </label>
            <label className="field"><span>Orientation</span>
              <select value={orientation} onChange={(e) => setOrientation(e.target.value as "paysage" | "portrait")}><option value="paysage">Paysage (conseillé)</option><option value="portrait">Portrait</option></select>
            </label>
            <label className="field"><span>Taille du texte</span>
              <select value={taille} onChange={(e) => setTaille(Number(e.target.value))}>{[7, 8, 9, 10, 11, 12].map((t) => <option key={t} value={t}>{t} pt</option>)}</select>
            </label>
          </div>
          <fieldset className="rg-colonnes">
            <legend>Colonnes à imprimer et exporter</legend>
            {COLONNES.map((c) => (
              <label key={c.cle} className="g-check"><input type="checkbox" checked={cols.has(c.cle)} onChange={() => basculer(c.cle)} /> {c.label}</label>
            ))}
          </fieldset>
          <p className="field-hint">La mise en page s&#39;adapte automatiquement : en-tête du centre, numérotation, en-têtes de colonnes répétés sur chaque page. Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&#39;impression.</p>
        </div>
      )}

      <div className="g-card rg-table-carte">
        <div className="rg-table-defile">
          <table className="g-table rg-table">
            <thead>
              <tr>
                <th>N°</th>
                {colonnes.map((c) => (
                  <th key={c.cle}><button type="button" onClick={() => trier(c.cle)}>{c.label}{tri.cle === c.cle ? (tri.sens === 1 ? " ▲" : " ▼") : ""}</button></th>
                ))}
                <th>Dossier</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((l, i) => (
                <tr key={l.id}>
                  <td>{i + 1}</td>
                  {colonnes.map((c) => (
                    <td key={c.cle} className={c.cle === "statut" ? `rg-statut is-${l.statut.toLowerCase().replace(/\s+/g, "-")}` : ""}>
                      {c.cle === "documents" ? (l.documents ? <span className="rg-docs">{l.documents}</span> : "—") : l[c.cle] || "—"}
                    </td>
                  ))}
                  <td className="rg-actions">
                    <Link href={l.dossier} className="btn-hero-ghost btn-sm"><FolderOpen size={14} /> {peutModifier ? "Dossier / modifier" : "Dossier"}</Link>
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={colonnes.length + 2} className="g-empty">Aucune personne dans cette liste.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
