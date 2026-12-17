import type { Metadata } from "next";
import QRCode from "qrcode";
import { AlertTriangle, RefreshCw } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import PrintButton from "@/components/PrintButton";
import TelechargerDocument from "@/components/TelechargerDocument";
import { requireGestion } from "@/lib/session";
import Onglets from "../Onglets";
import { renouvelerAffiches } from "../actions";
import TelechargerAffiche from "./TelechargerAffiche";

export const metadata: Metadata = { title: "Affiches de pointage" };

const SITE = "https://www.cefopexd.com";
const ETAPES_POINTAGE = ["1. Ouvrez l'appareil photo de votre téléphone", "2. Scannez ce QR code à l'arrivée et au départ", "3. Votre pointage est enregistré (nom, date, heure)"];
const AFFICHES = [
  { cat: "personnel" as const, titre: "POINTAGE DU PERSONNEL", sous: "Direction · Administration · Professeurs · Agents", couleur: "#0B22D6", fonce: "#050B47",
    etapes: ETAPES_POINTAGE, mention: "Réservé au personnel du centre", libelle: "personnel", fichier: "Affiche-pointage-personnel-CeFoPExD.jpg" },
  { cat: "apprenant" as const, titre: "POINTAGE DES APPRENANTS", sous: "Élèves · Étudiants · Stagiaires", couleur: "#D01B00", fonce: "#6E0B10",
    etapes: ETAPES_POINTAGE, mention: "Réservé aux apprenants inscrits", libelle: "apprenants", fichier: "Affiche-pointage-apprenants-CeFoPExD.jpg" },
];
/* Grande affiche publique : on scanne et on arrive sur le site */
const AFFICHE_SITE = {
  cat: "site", titre: "SCANNEZ, REJOIGNEZ-NOUS", sous: "Formations · Inscriptions · CeFoPExD TV · Visio · Campus · Chat", couleur: "#138800", fonce: "#050B47",
  etapes: ["1. Ouvrez l'appareil photo de votre téléphone", "2. Visez ce QR code", "3. Vous arrivez directement sur www.cefopexd.com"],
  mention: "Ouvert à tous : visiteurs, parents, candidats", libelle: "site web", fichier: "Affiche-QR-site-CeFoPExD.jpg",
  pied: "www.cefopexd.com · Lomé, Togo", logoCentre: true, lien: SITE,
};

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
    return { ...x, lien, svg, pied: `www.cefopexd.com · Compte CeFoPExD validé nécessaire`, logoCentre: false };
  }));
  const site = { ...AFFICHE_SITE, svg: await QRCode.toString(SITE, { type: "svg", margin: 0, errorCorrectionLevel: "H", color: { dark: AFFICHE_SITE.fonce, light: "#FFFFFF" } }) };
  const toutes = [...affiches, site];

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
        <PrintButton label="Imprimer les 3 affiches / Enregistrer en PDF" />
        <TelechargerDocument cible=".pt-affiche" nom="Affiches-pointage-CeFoPExD" titre="Télécharger les 3 affiches" />
        {toutes.map((x) => x.lien && <TelechargerAffiche key={x.cat} {...x} />)}
      </div>

      {gestion && (
        <details className="g-card pt-securite no-print">
          <summary><RefreshCw size={15} /> Une affiche a été volée ou photographiée ? (affiches n° {reglages?.version_affiche ?? 1})</summary>
          <p>
            À utiliser <b>seulement</b> si quelqu&#39;un a emporté ou pris en photo une affiche de pointage (pour pointer depuis chez lui).
            Un nouveau QR code est alors créé : les deux affiches de pointage déjà collées ne marchent plus, il faut imprimer et recoller les nouvelles.
            L&#39;affiche « Scannez, rejoignez-nous » (site web) n&#39;est pas concernée.
          </p>
          <ActionForm action={renouvelerAffiches} submitLabel="Renouveler les affiches de pointage" className="g-form" submitClassName="btn-hero-ghost btn-sm g-danger">
            <label className="g-check"><input type="checkbox" required /> Je confirme : les affiches de pointage actuellement collées ne fonctionneront plus.</label>
          </ActionForm>
        </details>
      )}

      <div className="pt-affiches">
        {toutes.map((x) => (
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
            <div className="pt-affiche-qr">
              <div dangerouslySetInnerHTML={{ __html: x.svg }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {x.logoCentre && <img src="/logo-cefopexd.png" alt="" className="pt-affiche-qr-logo" />}
            </div>
            <ol className="pt-affiche-etapes">
              {x.etapes.map((e, i) => <li key={i}><b>{i + 1}</b> {e.replace(/^\d+\.\s*/, "")}</li>)}
            </ol>
            <footer>
              <strong>{x.mention}</strong>
              <span>{x.cat === "site" ? x.pied : <>www.cefopexd.com · Un compte CeFoPExD validé est nécessaire · Affiche n° {reglages?.version_affiche ?? 1}</>}</span>
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}
