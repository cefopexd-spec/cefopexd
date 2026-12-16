import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/* Barre supérieure de la classe virtuelle */
export default function BarreClasse({ retour = "/classe", titre = "Classe virtuelle CeFoPExD", children }: { retour?: string; titre?: string; children?: React.ReactNode }) {
  return (
    <header className="chat-app-bar cv-bar">
      <Link href={retour} className="chat-app-back" aria-label="Retour"><ArrowLeft size={18} /></Link>
      <span className="chat-app-logo"><Image src="/logo-mark.png" alt="" fill sizes="32px" style={{ objectFit: "contain" }} /></span>
      <strong>{titre}</strong>
      <div className="cv-bar-actions">{children}</div>
    </header>
  );
}
