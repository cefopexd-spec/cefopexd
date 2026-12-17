import type { Metadata } from "next";
import PointageHorsLigne from "./PointageHorsLigne";

export const metadata: Metadata = { title: "Pointer sans Internet" };

/* =============================================
   POINTAGE SANS INTERNET (page gardée sur le téléphone par l'application)
   Ouverte automatiquement quand le pointage est demandé sans connexion.
   ============================================= */
export default function PointageHorsLignePage() {
  return <PointageHorsLigne />;
}
