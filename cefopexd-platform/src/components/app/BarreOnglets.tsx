"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, Home, LogIn, MessageCircle, Video } from "lucide-react";
import { useCompteApp } from "./CompteApp";

/* Pages plein écran sans barre du bas : discussion ouverte, salle vidéo, borne, documents imprimables, Studio */
const SANS_BARRE = [
  /^\/messagerie\/(?!appels$)./,
  /^\/visio/,
  /^\/live-camera/,
  /^\/classe\/[^/]+\/salle/,
  /^\/pointage\/borne/,
  /^\/visiteur/,
  /^\/gestion\/site/,
  /\/(attestation|fiche|recu|carte|cartes|badges)(\/|$)/,
  /^\/hors-ligne/,
];

const badge = (n: number) => (n > 99 ? "99+" : String(n));

/* =============================================
   BARRE D'ONGLETS DU BAS (téléphone et tablette) — comme une vraie application
   Accueil · Campus · Chat (au centre) · Visio · Mon espace — les logiciels du CeFoPExD
   ============================================= */
export default function BarreOnglets() {
  const pathname = usePathname() ?? "/";
  const { compte, messages, notifications } = useCompteApp();
  if (SANS_BARRE.some((r) => r.test(pathname))) return null;

  const actif = (prefixes: string[]) => prefixes.some((p) => (p === "/" ? pathname === "/" : pathname.startsWith(p)));
  const initiale = (compte?.prenom || "?").charAt(0).toUpperCase();

  return (
    <nav className="app-tabbar" aria-label="Navigation de l'application">
      <Link href="/" className={`app-tab ${actif(["/"]) ? "is-active" : ""}`} aria-current={actif(["/"]) ? "page" : undefined}>
        <Home size={22} />
        <span>Accueil</span>
      </Link>
      <Link href="/classe" className={`app-tab ${actif(["/classe"]) ? "is-active" : ""}`} aria-label="CeFoPExD Campus, les cours en ligne">
        <GraduationCap size={22} />
        <span>Campus</span>
      </Link>
      <Link href="/messagerie" className={`app-tab app-tab-centre ${actif(["/messagerie"]) ? "is-active" : ""}`} aria-label={`CeFoPExD Chat${messages ? ` (${messages} non lus)` : ""}`}>
        <span className="app-tab-bulle">
          <MessageCircle size={26} />
          {messages > 0 && <i className="app-badge">{badge(messages)}</i>}
        </span>
        <span>Chat</span>
      </Link>
      <Link href="/visio" className="app-tab app-tab-live" aria-label="CeFoPExD Visio, la visioconférence">
        <span className="app-tab-live-ico"><Video size={21} /><i aria-hidden /></span>
        <span>Visio</span>
      </Link>
      {compte ? (
        <Link href="/mon-espace" className={`app-tab ${actif(["/mon-espace", "/gestion", "/pointage", "/mon-compte"]) ? "is-active" : ""}`}>
          <span className="app-tab-avatar">
            {compte.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={compte.photo} alt="" referrerPolicy="no-referrer" />
              : <b>{initiale}</b>}
            {notifications > 0 && <i className="app-badge">{badge(notifications)}</i>}
          </span>
          <span>Mon espace</span>
        </Link>
      ) : (
        <Link href="/connexion" className={`app-tab ${actif(["/connexion", "/rejoindre", "/adhesion"]) ? "is-active" : ""}`}>
          <LogIn size={22} />
          <span>Connexion</span>
        </Link>
      )}
    </nav>
  );
}
