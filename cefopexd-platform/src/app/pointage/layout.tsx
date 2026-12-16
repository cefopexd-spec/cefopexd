import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: { default: "Pointage", template: "%s | Pointage CeFoPExD" },
  robots: { index: false, follow: false },
};

/* =============================================
   POINTAGE — interface plein écran, pensée pour le téléphone
   ============================================= */
export default function PointageLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="pt-app">
      <header className="chat-app-bar">
        <Link href="/mon-espace" className="chat-app-back" aria-label="Retour"><ArrowLeft size={18} /></Link>
        <span className="chat-app-logo"><Image src="/logo-mark.png" alt="" fill sizes="32px" style={{ objectFit: "contain" }} /></span>
        <strong>Pointage CeFoPExD</strong>
      </header>
      <main className="pt-main">{children}</main>
    </div>
  );
}
