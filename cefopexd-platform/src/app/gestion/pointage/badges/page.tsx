import type { Metadata } from "next";
import Image from "next/image";
import QRCode from "qrcode";
import PrintButton from "@/components/PrintButton";
import { requireGestion } from "@/lib/session";
import { roleLabel } from "@/lib/roles";
import Onglets from "../Onglets";

export const metadata: Metadata = { title: "Badges de pointage" };

type Props = { searchParams: Promise<{ cat?: string; q?: string }> };
type Badge = { personne_id: string; code: string; nom: string | null; prenom: string | null; detail: string | null; matricule: string | null };

/* =============================================
   BADGES À IMPRIMER (format carte, QR signé — infalsifiable)
   ============================================= */
export default async function BadgesPage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, role } = await requireGestion("pointage");
  const cat = p.cat === "apprenant" ? "apprenant" : "personnel";
  const { data, error } = await supabase.rpc("badges_pointage", { p_categorie: cat });
  const q = (p.q ?? "").toLowerCase();
  const badges = ((data ?? []) as Badge[]).filter((b) => !q || `${b.nom} ${b.prenom} ${b.matricule ?? ""} ${b.detail ?? ""}`.toLowerCase().includes(q));
  const svgs = await Promise.all(badges.map((b) => QRCode.toString(b.code, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#050B47", light: "#FFFFFF" } })));

  return (
    <>
      <div className="g-page-head no-print">
        <h1>Badges de pointage</h1>
        <p>Pour les personnes sans téléphone : la borne lit le badge avec sa caméra (mode « Lire les badges »). Chaque badge est signé et ne peut pas être fabriqué.</p>
      </div>
      <div className="no-print"><Onglets actif="badges" gestion={role === "dg" || role === "admin"} /></div>
      <form className="g-search no-print">
        <select name="cat" defaultValue={cat}>
          <option value="personnel">Personnel</option>
          <option value="apprenant">Apprenants</option>
        </select>
        <input type="search" name="q" defaultValue={p.q ?? ""} placeholder="Nom, matricule, filière…" />
        <button type="submit" className="btn-hero-primary btn-sm">Afficher</button>
        <PrintButton label="Imprimer les badges" />
      </form>
      {error && <div className="form-error" role="alert">{error.message}</div>}
      {badges.length === 0 && <p className="g-empty">Aucun badge à afficher.</p>}

      <div className="pt-badges">
        {badges.map((b, i) => (
          <article key={b.personne_id} className="pt-badge-card">
            <header>
              <span className="pt-badge-logo"><Image src="/logo-cefopexd.png" alt="CeFoPExD" fill sizes="120px" style={{ objectFit: "contain" }} /></span>
              <small>{cat === "personnel" ? "Badge personnel" : "Carte d'apprenant"}</small>
            </header>
            <div className="pt-badge-qr" dangerouslySetInnerHTML={{ __html: svgs[i] }} />
            <strong>{b.prenom} {b.nom}</strong>
            <span>{cat === "personnel" ? (b.detail && b.detail.length > 12 ? b.detail : roleLabel(b.detail ?? "")) : b.detail}</span>
            {b.matricule && <small>Matricule {b.matricule}</small>}
          </article>
        ))}
      </div>
    </>
  );
}
