import type { Metadata, Viewport } from "next";
import CoqueLive from "./CoqueLive";

export const metadata: Metadata = {
  title: { default: "CeFoPExD Live", template: "%s | CeFoPExD Live" },
  description: "CeFoPExD Live, la visioconférence du CeFoPExD : réunions, cours en ligne, conférences et grands événements en direct.",
  manifest: "/visio/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CeFoPExD Live", statusBarStyle: "black-translucent" },
  icons: { icon: "/live/cefolive-192.png", apple: "/live/cefolive-apple-180.png" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#070B2E", colorScheme: "dark" };

/* =============================================
   CEFOPEXD LIVE — plateforme de visioconférence propre au CeFoPExD
   (site, application Windows / Linux / Chromebook, application Android)
   ============================================= */
export default function VisioLayout({ children }: { children: React.ReactNode }) {
  return <CoqueLive>{children}</CoqueLive>;
}
