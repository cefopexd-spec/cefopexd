import type { Metadata, Viewport } from "next";
import Portail from "./Portail";

export const metadata: Metadata = {
  title: "Accueil des visiteurs | CeFoPExD",
  description: "Enregistrement des visiteurs au portail du centre CeFoPExD.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#050B47" };

type Props = { searchParams: Promise<{ c?: string; j?: string }> };

/* =============================================
   PORTAIL DES VISITEURS : page ouverte en scannant l'affiche du portail
   ?c=<code de l'affiche>   ·   ?j=<QR personnel du visiteur>
   ============================================= */
export default async function VisiteurPage({ searchParams }: Props) {
  const { c, j } = await searchParams;
  const code = (c ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 40);
  const jeton = (j ?? "").replace(/[^a-f0-9]/gi, "").slice(0, 80);
  return <Portail code={code} jetonUrl={jeton} />;
}
