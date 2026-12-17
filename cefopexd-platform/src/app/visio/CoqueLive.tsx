"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CalendarDays, CalendarPlus, Download, GraduationCap, Hash, Headphones, Home, LogIn, Menu, MessagesSquare,
  PlayCircle, Plus, Presentation, Radio, Users, X, ExternalLink,
} from "lucide-react";
import { LogoCefoLive } from "@/components/marques/Logos";
import { estPersonnelApp, useCompteApp } from "@/components/app/CompteApp";

type Lien = { href: string; label: string; Ico: typeof Home; personnel?: boolean; horsApp?: boolean; aide?: string };

/* =============================================
   MENU DE CEFOPEXD LIVE — la plateforme de visioconférence du centre
   ============================================= */
const SECTIONS: { titre: string; liens: Lien[] }[] = [
  {
    titre: "Espace Live",
    liens: [
      { href: "/visio", label: "Accueil Live", Ico: Home },
      { href: "/visio/nouvelle", label: "Nouvelle réunion", Ico: Plus, personnel: true, aide: "Instantanée" },
      { href: "/visio/rejoindre", label: "Rejoindre avec un code", Ico: Hash },
      { href: "/visio/agenda", label: "Agenda des sessions", Ico: CalendarDays },
      { href: "/classe/programmer", label: "Programmer", Ico: CalendarPlus, personnel: true },
    ],
  },
  {
    titre: "Programmes",
    liens: [
      { href: "/visio/agenda?type=cours", label: "Cours en ligne", Ico: GraduationCap },
      { href: "/visio/agenda?type=reunion", label: "Réunions", Ico: Users },
      { href: "/visio/agenda?type=evenement", label: "Conférences & colloques", Ico: Presentation },
      { href: "/visio/agenda?type=direct", label: "Directs", Ico: Radio },
    ],
  },
  {
    titre: "Outils",
    liens: [
      { href: "/visio/enregistrements", label: "Enregistrements", Ico: PlayCircle },
      { href: "/visio/materiel", label: "Tester caméra et micro", Ico: Headphones },
      { href: "/logiciels#cefopexd-live", label: "Télécharger l'application", Ico: Download, horsApp: true },
      { href: "/messagerie", label: "CeFoPExD Chat", Ico: MessagesSquare, aide: "Messagerie" },
    ],
  },
];

export default function CoqueLive({ children }: { children: React.ReactNode }) {
  return (
    <div className="lv-app">
      <Suspense fallback={<Navigation actif={() => false} />}>
        <NavigationActive />
      </Suspense>
      <main className="lv-main">{children}</main>
    </div>
  );
}

function NavigationActive() {
  const chemin = usePathname() ?? "/visio";
  const params = useSearchParams();
  const type = params?.get("type") ?? "";
  const actif = (href: string) => {
    const [p, q] = href.split("?");
    if (q) return chemin === p && q === `type=${type}`;
    if (p === "/visio") return chemin === "/visio";
    if (p === "/visio/agenda") return chemin === p && !type;
    return chemin.startsWith(p);
  };
  return <Navigation actif={actif} />;
}

function Navigation({ actif }: { actif: (href: string) => boolean }) {
  const { compte } = useCompteApp();
  const personnel = estPersonnelApp(compte);
  const [ouvert, setOuvert] = useState(false);
  const [dansApp, setDansApp] = useState(false);
  const chemin = usePathname();

  useEffect(() => {
    // Application CeFoPExD Live (Windows, Linux, Android) : pas de lien de téléchargement
    const ua = navigator.userAgent;
    const app = /CeFoPExDLive/i.test(ua) || window.matchMedia("(display-mode: standalone)").matches;
    const t = window.setTimeout(() => setDansApp(app), 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => setOuvert(false), 0);
    return () => window.clearTimeout(t);
  }, [chemin]);

  const visible = (l: Lien) => (!l.personnel || personnel) && (!l.horsApp || !dansApp);
  const initiale = (compte?.prenom || "?").charAt(0).toUpperCase();

  const corps = (
    <>
      <Link href="/visio" className="lv-marque" aria-label="CeFoPExD Live — accueil">
        <LogoCefoLive taille={42} />
        <span><strong>CeFoPExD Live</strong><small>La visioconférence du centre</small></span>
      </Link>
      {personnel && (
        <Link href="/visio/nouvelle" className="lv-cta"><Plus size={18} /> Nouvelle réunion</Link>
      )}
      <nav className="lv-nav" aria-label="Menu de CeFoPExD Live">
        {SECTIONS.map((s) => {
          const liens = s.liens.filter(visible);
          if (!liens.length) return null;
          return (
            <div key={s.titre} className="lv-nav-section">
              <h3>{s.titre}</h3>
              {liens.map(({ href, label, Ico, aide }) => (
                <Link key={href} href={href} className={`lv-nav-lien ${actif(href) ? "is-active" : ""}`} aria-current={actif(href) ? "page" : undefined}>
                  <Ico size={18} />
                  <span>{label}</span>
                  {aide && <small>{aide}</small>}
                </Link>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="lv-pied">
        {compte ? (
          <Link href="/mon-espace" className="lv-moi">
            <span className="lv-avatar">
              {compte.photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={compte.photo} alt="" referrerPolicy="no-referrer" />
                : <b>{initiale}</b>}
            </span>
            <span><strong>{compte.prenom || "Mon compte"}</strong><small>Mon espace CeFoPExD</small></span>
          </Link>
        ) : (
          <Link href="/connexion?next=/visio" className="lv-moi"><span className="lv-avatar"><LogIn size={18} /></span><span><strong>Se connecter</strong><small>Compte CeFoPExD</small></span></Link>
        )}
        <Link href="/" className="lv-site"><ExternalLink size={15} /> Site du CeFoPExD</Link>
      </div>
    </>
  );

  return (
    <>
      {/* Grand écran : menu latéral permanent */}
      <aside className="lv-side">{corps}</aside>

      {/* Téléphone et tablette : barre du haut, tiroir et barre du bas propres à CeFoPExD Live */}
      <header className="lv-top">
        <Link href="/visio" className="lv-top-marque"><LogoCefoLive taille={34} /><strong>CeFoPExD Live</strong></Link>
        <button type="button" className="lv-top-btn" onClick={() => setOuvert(true)} aria-label="Ouvrir le menu" aria-expanded={ouvert}><Menu size={20} /></button>
      </header>
      <div className={`lv-voile ${ouvert ? "is-open" : ""}`} onClick={() => setOuvert(false)} aria-hidden />
      <aside className={`lv-tiroir ${ouvert ? "is-open" : ""}`} aria-hidden={!ouvert} inert={!ouvert}>
        <button type="button" className="lv-tiroir-fermer" onClick={() => setOuvert(false)} aria-label="Fermer le menu"><X size={20} /></button>
        {corps}
      </aside>
      <nav className="lv-tabbar" aria-label="Navigation CeFoPExD Live">
        <Link href="/visio" className={`lv-tab ${actif("/visio") ? "is-active" : ""}`}><Home size={22} /><span>Accueil</span></Link>
        <Link href="/visio/agenda" className={`lv-tab ${actif("/visio/agenda") ? "is-active" : ""}`}><CalendarDays size={22} /><span>Agenda</span></Link>
        <Link href={personnel ? "/visio/nouvelle" : "/visio/rejoindre"} className="lv-tab lv-tab-centre" aria-label={personnel ? "Nouvelle réunion" : "Rejoindre une réunion"}>
          <span className="lv-tab-bulle">{personnel ? <Plus size={28} /> : <Hash size={26} />}</span>
          <span>{personnel ? "Nouvelle" : "Rejoindre"}</span>
        </Link>
        <Link href="/visio/enregistrements" className={`lv-tab ${actif("/visio/enregistrements") ? "is-active" : ""}`}><PlayCircle size={22} /><span>Replays</span></Link>
        <button type="button" className="lv-tab" onClick={() => setOuvert(true)}><Menu size={22} /><span>Menu</span></button>
      </nav>
    </>
  );
}
