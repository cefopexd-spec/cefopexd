import type { Metadata } from "next";
import QRCode from "qrcode";
import { ExternalLink, Power, RefreshCw } from "lucide-react";
import PrintButton from "@/components/PrintButton";
import TelechargerDocument from "@/components/TelechargerDocument";
import { requireGestion } from "@/lib/session";
import { GUIDE_VISITEUR } from "@/lib/visiteurs";
import OngletsVisiteurs from "../Onglets";
import { basculerPortail, renouvelerAfficheVisiteurs } from "../actions";

export const metadata: Metadata = { title: "Affiche QR du portail" };

const SITE = "https://www.cefopexd.com";

/* =============================================
   AFFICHE DU PORTAIL À IMPRIMER : QR code et guide du visiteur en 6 étapes
   ============================================= */
export default async function AfficheVisiteurs() {
  const { supabase, role } = await requireGestion("visiteurs");
  const direction = role === "dg" || role === "admin";
  const { data: r, error } = await supabase.from("visiteurs_reglages").select("code, version, actif").eq("id", 1).maybeSingle();
  const lien = r?.code ? `${SITE}/visiteur?c=${r.code}` : "";
  const svg = lien ? await QRCode.toString(lien, { type: "svg", margin: 0, errorCorrectionLevel: "H", color: { dark: "#050B47", light: "#FFFFFF" } }) : "";

  return (
    <>
      <div className="g-page-head no-print">
        <h1>Affiche QR du portail</h1>
        <p>Imprimez cette affiche (A4 ou A3) et collez-la au portail, à hauteur des yeux. Les visiteurs scannent le QR code avec l&#39;appareil photo de leur téléphone : aucun compte, aucune application, aucune validation à attendre. Les arrivées et les sorties s&#39;affichent automatiquement dans « Visites du jour ».</p>
      </div>
      <div className="no-print"><OngletsVisiteurs actif="affiche" /></div>

      {(error || !r) && <div className="form-error no-print" role="alert">Module visiteurs pas encore installé dans la base (migration à appliquer).</div>}
      {r && !r.actif && <div className="form-error no-print" role="alert">L&#39;enregistrement par affiche est fermé : les visiteurs doivent passer par le gardien.</div>}

      {lien && (
        <div className="g-actions no-print">
          <PrintButton label="Imprimer l'affiche / Enregistrer en PDF" />
          <TelechargerDocument cible=".vg-affiche" nom="Affiche-visiteurs-portail-CeFoPExD" titre="Télécharger l'affiche" />
          <a href={lien} target="_blank" rel="noreferrer" className="btn-hero-ghost btn-sm"><ExternalLink size={15} /> Tester comme un visiteur</a>
        </div>
      )}

      {direction && r && (
        <details className="g-card pt-securite no-print">
          <summary><RefreshCw size={15} /> Affiche volée, photographiée ou à suspendre ? (affiche n° {r.version})</summary>
          <p>« Renouveler » crée un nouveau QR code : l&#39;affiche actuelle ne fonctionne plus et il faut imprimer la nouvelle. Les QR codes personnels des visiteurs (pour la sortie) restent valables.</p>
          <div className="g-actions">
            <form action={renouvelerAfficheVisiteurs}><button type="submit" className="btn-hero-ghost btn-sm g-danger"><RefreshCw size={14} /> Renouveler l&#39;affiche</button></form>
            <form action={basculerPortail}>
              <input type="hidden" name="actif" value={r.actif ? "0" : "1"} />
              <button type="submit" className="btn-hero-ghost btn-sm"><Power size={14} /> {r.actif ? "Fermer l'enregistrement par affiche" : "Rouvrir l'enregistrement par affiche"}</button>
            </form>
          </div>
        </details>
      )}

      {lien && (
        <div className="vg-affiches">
          <article className="vg-affiche">
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-cefopexd.png" alt="CeFoPExD" />
              <p>Centre de Formation Professionnelle d&#39;Excellence de Dévikinmé</p>
            </header>
            <div className="vg-affiche-bandeau">
              <h2>ACCUEIL DES VISITEURS</h2>
              <p>Enregistrez votre arrivée et votre sortie avec votre téléphone</p>
            </div>
            <div className="vg-affiche-milieu">
              <div className="vg-affiche-qr">
                <div dangerouslySetInnerHTML={{ __html: svg }} />
                <span>Scannez-moi avec l&#39;appareil photo</span>
              </div>
            </div>
            <ol className="vg-affiche-guide">
              {GUIDE_VISITEUR.map((g, i) => (
                <li key={g.t}><b>{i + 1}</b><div><strong>{g.t}</strong><span>{g.d}</span></div></li>
              ))}
            </ol>
            <footer>
              <strong>Pas de téléphone ? Le gardien vous enregistre.</strong>
              <span>Déjà venu ? Seules l&#39;heure d&#39;arrivée et l&#39;heure de sortie sont demandées.</span>
              <small>www.cefopexd.com · Données utilisées uniquement pour la sécurité du centre · Affiche n° {r!.version}</small>
            </footer>
          </article>
        </div>
      )}
    </>
  );
}
