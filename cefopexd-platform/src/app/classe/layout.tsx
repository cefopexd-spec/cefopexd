import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "CeFoPExD Campus", template: "%s | CeFoPExD Campus" },
  robots: { index: false, follow: false },
};

/* =============================================
   CEFOPEXD CAMPUS — les cours en ligne du centre (les salles en direct sont celles de CeFoPExD Visio)
   ============================================= */
export default function ClasseLayout({ children }: { children: React.ReactNode }) {
  return <div className="cv-app">{children}</div>;
}
