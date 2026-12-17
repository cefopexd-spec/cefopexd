import Link from "next/link";
import { BarChart3, CalendarRange, Monitor, Printer, QrCode, Settings, Table2 } from "lucide-react";

/* Sous-menu du pointage */
export default function Onglets({ actif, gestion }: { actif: string; gestion: boolean }) {
  const liens = [
    { key: "jour", href: "/gestion/pointage", label: "Tableau du jour", Icone: Table2 },
    { key: "journal", href: "/gestion/pointage/journal", label: "Journal du DG (21 h)", Icone: CalendarRange },
    { key: "rapports", href: "/gestion/pointage/rapports", label: "Rapports & bilans", Icone: BarChart3 },
    { key: "affiches", href: "/gestion/pointage/affiches", label: "Affiches QR à imprimer", Icone: Printer },
    { key: "badges", href: "/gestion/pointage/badges", label: "Badges", Icone: QrCode },
    ...(gestion ? [{ key: "reglages", href: "/gestion/pointage/reglages", label: "Réglages", Icone: Settings }] : []),
  ];
  return (
    <nav className="g-tabs" aria-label="Pointage">
      {liens.map(({ key, href, label, Icone }) => (
        <Link key={key} href={href} className={actif === key ? "is-active" : ""}><Icone size={15} /> {label}</Link>
      ))}
      <Link href="/pointage/borne" target="_blank" className="g-tabs-cta"><Monitor size={15} /> Ouvrir la borne</Link>
    </nav>
  );
}
