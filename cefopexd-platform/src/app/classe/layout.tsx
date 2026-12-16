import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Classe virtuelle", template: "%s | Classe virtuelle CeFoPExD" },
  robots: { index: false, follow: false },
};

/* =============================================
   CLASSE VIRTUELLE — cours en ligne, réunions, grands événements en direct
   ============================================= */
export default function ClasseLayout({ children }: { children: React.ReactNode }) {
  return <div className="cv-app">{children}</div>;
}
