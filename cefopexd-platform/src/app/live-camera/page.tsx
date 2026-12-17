import type { Metadata, Viewport } from "next";
import CameraDistante from "./CameraDistante";

export const metadata: Metadata = { title: "Caméra CeFoPExD Live", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#070B2E", width: "device-width", initialScale: 1, viewportFit: "cover" };

/* =============================================
   CeFoPExD Live — CE TÉLÉPHONE DEVIENT UNE CAMÉRA DE LA SALLE
   Ouvert en scannant le QR code affiché par l'animateur.
   ============================================= */
export default function PageCamera() {
  return <CameraDistante />;
}
