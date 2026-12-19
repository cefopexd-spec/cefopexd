import Link from "next/link";
import { BookUser, CalendarDays, FileText, ScanFace, Printer, UserPlus } from "lucide-react";

/* Sous-menu des visiteurs */
export default function OngletsVisiteurs({ actif }: { actif: string }) {
  const liens = [
    { key: "jour", href: "/gestion/visiteurs", label: "Visites du jour", Icone: CalendarDays },
    { key: "visages", href: "/gestion/visiteurs?vue=visages", label: "Contrôle des visages", Icone: ScanFace },
    { key: "registre", href: "/gestion/visiteurs?vue=registre", label: "Registre des visiteurs", Icone: BookUser },
    { key: "rapport", href: "/gestion/visiteurs/rapport", label: "Rapport journalier", Icone: FileText },
    { key: "affiche", href: "/gestion/visiteurs/affiche", label: "Affiche QR du portail", Icone: Printer },
  ];
  return (
    <nav className="g-tabs" aria-label="Visiteurs">
      {liens.map(({ key, href, label, Icone }) => (
        <Link key={key} href={href} className={actif === key ? "is-active" : ""}><Icone size={15} /> {label}</Link>
      ))}
      <Link href="/visiteur" target="_blank" className="g-tabs-cta"><UserPlus size={15} /> Enregistrer un visiteur</Link>
    </nav>
  );
}
