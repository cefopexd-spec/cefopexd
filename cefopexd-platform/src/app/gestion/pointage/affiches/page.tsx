import type { Metadata } from "next";
import QRCode from "qrcode";
import { AlertTriangle, RefreshCw } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import PrintButton from "@/components/PrintButton";
import { requireGestion } from "@/lib/session";
import Onglets from "../Onglets";
import { renouvelerAffiches } from "../actions";
import TelechargerAffiche from "./TelechargerAffiche";

export const metadata: Metadata = { title: "Affiches de pointage" };

const SITE = "https://www.cefopexd.com";
const AFFICHES = [
  { cat: "personnel" as const, titre: "POINTAGE DU PERSONNEL", sous: "Direction · Administration · Professeurs · Agents", couleur: "#0B22D6", fonce: "#050B47" },
  { cat: "apprenant" as const, titre: "POINTAGE DES APPRENANTS", sous: "Élèves · Étudiants · Stagiaires", couleur: "#D61F26", fonce: "#6E0B10" },
];

/* =============================================
   AFFICHES DE POINTAGE À IMPRIMER ET À COLLER DANS LE CENTRE
   Une affiche pour le personnel, une pour les apprenants : chacun scanne la sienne
   à l'arrivée et au départ. Le QR est signé ; « Renouveler » invalide les anciennes affiches.
   ============================================= */
export default async function AffichesPage() {
  const { supabase, role } = await requireGestion("pointage");
  const gestion = role === "dg" || role === "admin";
  const [p, a, { data: reglages }] = await Promise.all([
    supabase.rpc("jeton_affiche", { p_categorie: "personnel" }),
    supabase.rpc("jeton_affiche", { p_categorie: "apprenant" }),
    supabase.from("pointage_reglages").select("geo_actif, version_affiche, affiches_actives").eq("id", 1).maybeSingle(),
  ]);
  const jetons = { personnel: p.data as string | null, apprenant: a.data as string | null };
  const erreur = p.error?.message ?? a.error?.message;

  const affiches = await Promise.all(AFFICHES.map(async (x) => {
    const lien = jetons[x.cat] ? `${SITE}/pointage/scan?c=${encodeURIComponent(jetons[x.cat]!)}` : "";
    const svg = lien ? await QRCode.toString(lien, { type: "svg", margin: 0, errorCorrectionLevel: "H", color: { dark: x.fonce, light: "#FFFFFF" } }) : "";
    return { ...x, lien, svg };
  }));

  return (
    <>
      <div className="g-page-head no-print">
        <h1>Affiches de pointage</h1>
        <p>Imprimez ces deux affiches et collez-les à l&#39;entrée du centre (et dans les salles). À l&#39;arrivée et au départ, chacun ouvre l&#39;appareil photo de son téléphone ou le scanneur de l&#39;application, scanne <b>son</b> affiche, et le pointage est enregistré avec son nom, son statut, la date et l&#39;heure.</p>
      </div>
      <div className="no-print"><Onglets actif="affiches" gestion={gestion} /></div>

      {erreur && <div className="form-error no-print" role="alert">{erreur}</div>}
      {reglages && !reglages.geo_actif && (
        <div className="g-card pt-alerte no-print">
          <AlertTriangle size={18} />
          <p>Conseil : activez la <b>vérification de la position</b> dans les réglages du pointage. Ainsi, une photo de l&#39;affiche ne permet pas de pointer depuis chez soi.</p>
        </div>
      )}

      <div className="g-actions no-print">
        <PrintButton label="Imprimer les 2 affiches / Enregistrer en PDF" />
        {affiches.map((x) => x.lien && <TelechargerAffiche key={x.cat} {...x} />)}
        {gestion && (
          <ActionForm action={renouvelerAffiches} submitLabel="Renouveler les affiches (les anciennes ne marcheront plus)" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
            <span className="field-hint"><RefreshCw size={13} /> Version actuelle : {reglages?.version_affiche ?? 1}</span>
          </ActionForm>
        )}
      </div>

      <div className="pt-affiches">
        {affiches.map((x) => (
          <article key={x.cat} className="pt-affiche" style={{ ["--aff" as string]: x.couleur, ["--aff-fonce" as string]: x.fonce }}>
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-cefopexd.png" alt="CeFoPExD" className="pt-affiche-logo" />
              <p>Centre de Formation Professionnelle d&#39;Excellence de Dévikinmé</p>
            </header>
            <div className="pt-affiche-bandeau">
              <h2>{x.titre}</h2>
              <p>{x.sous}</p>
            </div>
            <div className="pt-affiche-qr" dangerouslySetInnerHTML={{ __html: x.svg }} />
            <ol className="pt-affiche-etapes">
              <li><b>1</b> Ouvrez l&#39;appareil photo de votre téléphone (ou « Pointer » dans l&#39;application CeFoPExD).</li>
              <li><b>2</b> Scannez ce QR code à votre <u>arrivée</u> et à votre <u>départ</u>.</li>
              <li><b>3</b> Votre pointage est enregistré avec votre nom, la date et l&#39;heure.</li>
            </ol>
            <footer>
              <strong>{x.cat === "personnel" ? "Réservé au personnel du centre" : "Réservé aux apprenants inscrits"}</strong>
              <span>www.cefopexd.com · Un compte CeFoPExD validé est nécessaire · Affiche n° {reglages?.version_affiche ?? 1}</span>
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}
