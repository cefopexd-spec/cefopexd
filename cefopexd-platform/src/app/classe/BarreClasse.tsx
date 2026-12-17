import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoCefoCampus } from "@/components/marques/Logos";

/* Barre supérieure de CeFoPExD Campus */
export default function BarreClasse({ retour = "/classe", titre = "CeFoPExD Campus", children }: { retour?: string; titre?: string; children?: React.ReactNode }) {
  return (
    <header className="chat-app-bar cv-bar">
      <Link href={retour} className="chat-app-back" aria-label="Retour"><ArrowLeft size={18} /></Link>
      <LogoCefoCampus taille={32} className="chat-app-marque" />
      <strong>{titre}</strong>
      <div className="cv-bar-actions">{children}</div>
    </header>
  );
}
