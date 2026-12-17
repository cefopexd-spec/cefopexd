"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import SocialIcons from "@/components/SocialIcons";
import { Menu, X, ChevronDown, Search, LogIn, Phone, Mail, UserRound, Bell, ScanLine } from "lucide-react";
import MenuApp from "@/components/app/MenuApp";
import { estPersonnelApp, useCompteApp } from "@/components/app/CompteApp";
import { Icone } from "@/lib/site/icones";
import { nonOptimise } from "@/lib/site/images";
import type { SiteConfig } from "@/lib/site/types";

/* =============================================
   DONNÉES DE L'EN-TÊTE (modifiables dans le Studio du site)
   ============================================= */
export type EnteteData = {
  logo: string;
  nom: string;
  entete: SiteConfig["entete"];
  telephones: string[];
  email: string;
  reseaux: SiteConfig["reseaux"];
};

/* Plateformes du centre (ligne sous le menu, aux couleurs du logo) */
const PLATEFORMES = [
  { label: "CeFoPExD TV", court: "TV", sous: "La chaîne du centre", href: "/tv", icone: "monitor", ton: "rouge" },
  { label: "CeFoPExD Visio", court: "Visio", sous: "Réunions et directs en visioconférence", href: "/visio", icone: "video", ton: "orange" },
  { label: "CeFoPExD Campus", court: "Campus", sous: "Cours en ligne par filière", href: "/classe", icone: "graduation-cap", ton: "bleu" },
  { label: "CeFoPExD Chat", court: "Chat", sous: "Messagerie du centre", href: "/messagerie", icone: "message-circle", ton: "vert" },
  { label: "Logiciels", court: "Logiciels", sous: "Applications à télécharger", href: "/logiciels", icone: "download", ton: "bleu" },
];

/* =============================================
   COMPOSANT HEADER
   ============================================= */
export default function Header({ site }: { site: EnteteData }) {
  const { entete } = site;
  const menuStudio = entete.menu
    .filter((m) => m.visible !== false)
    .map((m) => {
      const enfants = (m.enfants ?? []).filter((c) => c.visible !== false);
      return { ...m, children: enfants.length ? enfants : undefined };
    });
  // Les 4 plateformes du centre ont leur propre ligne, sous le menu habituel (toujours visibles)
  const estPlateforme = (href: string) => PLATEFORMES.some((p) => p.href === href);
  const NAV_ITEMS = menuStudio
    .filter((m) => !estPlateforme(m.href))
    .map((m) => ({ ...m, children: m.children?.filter((c) => !estPlateforme(c.href)) }))
    .map((m) => ({ ...m, children: m.children?.length ? m.children : undefined }));
  const STRIP_ITEMS = NAV_ITEMS;
  const tel = site.telephones[0] ?? "";
  const [scrolled, setScrolled]         = useState(false);
  const [mobileOpen, setMobileOpen]     = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [searchOpen, setSearchOpen]     = useState(false);
  const [searchQuery, setSearchQuery]   = useState("");
  const { compte, notifications } = useCompteApp();
  // Apprenants et personnel validés : bouton « Pointer » toujours visible (ouvre directement la caméra)
  const pointeur = !!compte && compte.statut === "valide" && (estPersonnelApp(compte) || compte.role === "apprenant");
  const pathname = usePathname();
  const dropdownRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Écoute du scroll */
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  /* Fermeture si clic dehors */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* Focus recherche */
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  /* Fermeture menu mobile sur changement de page */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
    setActiveDropdown(null);
  }, [pathname]);

  /* Ouverture au survol, fermeture avec un léger délai pour atteindre le sous-menu */
  const openDropdown = (label: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setActiveDropdown(label);
  };
  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setActiveDropdown(null), 180);
  };

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href.endsWith("/") ? href : `${href}/`) || pathname.startsWith(`${href}?`);
  const itemActif = (item: (typeof NAV_ITEMS)[number]) => isActive(item.href) || !!item.children?.some((c) => isActive(c.href));

  return (
    <>
      {/* ========== HEADER PRINCIPAL ========== */}
      <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
        <div className="container header-container">
          <div className="header-row">

            {/* ---- Logo officiel ---- */}
            <Link href="/" className="header-logo" aria-label={`${site.nom} — Accueil`}>
              <Image
                src={site.logo} unoptimized={nonOptimise(site.logo)}
                alt={`Logo ${site.nom}`}
                fill
                sizes="168px"
                style={{ objectFit: "contain", objectPosition: "left center" }}
                priority
              />
            </Link>

            {/* ---- Contacts rapides (grand écran) ---- */}
            {entete.afficherContacts && <div className="header-contact">
              {tel && <a href={`tel:${tel.replace(/\s/g, "")}`}>
                <span className="header-contact-ico" style={{ background: "rgba(34,192,3,0.12)", color: "var(--secondary-text)" }}>
                  <Phone size={15} />
                </span>
                <span><small>{entete.texteAppel}</small>{tel}</span>
              </a>}
              {site.email && <a href={`mailto:${site.email}`}>
                <span className="header-contact-ico" style={{ background: "rgba(248,35,3,0.1)", color: "var(--accent-text)" }}>
                  <Mail size={15} />
                </span>
                <span><small>{entete.texteEcrire}</small>{site.email}</span>
              </a>}
              {entete.afficherReseaux && <div className="header-social">
                <SocialIcons reseaux={site.reseaux} variant="light" size={14} />
              </div>}
            </div>}

            {/* ---- Actions droite ---- */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, marginLeft: "auto" }}>
              {/* Recherche */}
              {!entete.afficherRecherche ? null : searchOpen ? (
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  background: "var(--bg-soft)",
                  borderRadius: "var(--radius-full)",
                  padding: "6px 12px",
                  border: "2px solid var(--primary)",
                  animation: "fadeInRight 0.2s ease",
                }}>
                  <Search size={16} color="var(--muted)" />
                  <input
                    ref={searchRef}
                    type="text"
                    placeholder="Rechercher..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      border: "none",
                      background: "transparent",
                      outline: "none",
                      fontSize: "0.88rem",
                      width: "150px",
                      fontFamily: "var(--font-body)",
                    }}
                    onKeyDown={(e) => e.key === "Escape" && setSearchOpen(false)}
                  />
                  <button onClick={() => setSearchOpen(false)} aria-label="Fermer la recherche" style={{ border: "none", background: "transparent", cursor: "pointer" }}>
                    <X size={14} color="var(--muted)" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setSearchOpen(true)}
                  aria-label="Rechercher"
                  className="header-icon-btn header-search"
                >
                  <Search size={18} />
                </button>
              )}

              {/* Pointage : scan direct du QR code */}
              {pointeur && (
                <Link href="/pointage?scan=1" className="header-icon-btn header-pointage" aria-label="Pointer (scanner le QR code)" title="Pointer">
                  <ScanLine size={19} />
                  <span className="header-pointage-texte">Pointer</span>
                </Link>
              )}

              {/* Notifications (téléphone) */}
              {compte && (
                <Link href="/mon-espace#notifications" className="header-icon-btn show-mobile header-cloche" aria-label={notifications ? `${notifications} notification(s) non lue(s)` : "Notifications"}>
                  <Bell size={19} />
                  {!!notifications && <i className="app-badge">{notifications > 99 ? "99+" : notifications}</i>}
                </Link>
              )}

              {/* Connexion (ou accès à l'espace personnel si connecté) */}
              {compte ? (
                <Link href="/mon-espace" className="header-login header-account" aria-label="Mon espace">
                  {compte.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={compte.photo} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    <UserRound size={15} />
                  )}
                  <span className="login-text">Mon espace</span>
                </Link>
              ) : (
                <Link href="/connexion" className="header-login" aria-label="Se connecter">
                  <LogIn size={15} />
                  <span className="login-text">{entete.texteConnexion}</span>
                </Link>
              )}

              {/* Bouton S'inscrire */}
              {entete.boutonCta?.label && (
                <Link href={entete.boutonCta.href || "/"} className="header-cta">
                  {entete.boutonCta.label}
                </Link>
              )}

              {/* Burger mobile */}
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
                className="header-icon-btn show-mobile header-burger"
                aria-expanded={mobileOpen}
              >
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>

        {/* ========== LIGNE DU MENU HORIZONTAL ========== */}
        <div className="header-nav-row">
          <div className="container header-container">
            {/* ---- Menu desktop avec sous-menus ---- */}
            <nav ref={dropdownRef} className="main-nav" aria-label="Menu principal">
              {NAV_ITEMS.map((item) => (
                <div
                  key={item.label}
                  style={{ position: "relative" }}
                  onMouseEnter={item.children ? () => openDropdown(item.label) : undefined}
                  onMouseLeave={item.children ? scheduleClose : undefined}
                >
                  {item.children ? (
                    <>
                      <button
                        onClick={() =>
                          setActiveDropdown(activeDropdown === item.label ? null : item.label)
                        }
                        className={`nav-link ${itemActif(item) ? "is-active" : ""}`}
                        aria-expanded={activeDropdown === item.label}
                        aria-haspopup="true"
                      >
                        <Icone nom={item.icone} size={15} className="nav-ico" />
                        <span className="nav-texte">{item.label}</span>
                        <ChevronDown
                          size={14}
                          style={{
                            transition: "transform 0.2s",
                            transform: activeDropdown === item.label ? "rotate(180deg)" : "rotate(0deg)",
                          }}
                        />
                      </button>
  
                      {/* Sous-menu */}
                      {activeDropdown === item.label && (
                        <div className="nav-dropdown">
                          {item.children.map((child) => (
                            <Link
                              key={child.href}
                              href={child.href}
                              className={`dropdown-link ${isActive(child.href) ? "is-active" : ""}`}
                            >
                              <span className="dropdown-icon"><Icone nom={child.icone} size={16} /></span>
                              {child.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <Link
                      href={item.href}
                      className={`nav-link ${isActive(item.href) ? "is-active" : ""}`}
                    >
                      <Icone nom={item.icone} size={15} className="nav-ico" />
                      <span className="nav-texte">{item.label}</span>
                    </Link>
                  )}
                </div>
              ))}
            </nav>

            {/* ---- Menu mobile : liens principaux défilables au doigt ---- */}
            <nav className="nav-strip" aria-label="Menu principal (mobile)">
              {STRIP_ITEMS.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`nav-strip-link ${isActive(item.href) ? "is-active" : ""}`}
                >
                  <Icone nom={item.icone} size={15} />
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* ========== LIGNE DES PLATEFORMES (sous le menu, sur tous les écrans) ========== */}
        <nav className="header-plateformes" aria-label="Plateformes CeFoPExD">
          <div className="container header-container">
            {PLATEFORMES.map((p) => (
              <Link key={p.href} href={p.href} className={`plat-lien is-${p.ton} ${isActive(p.href) ? "is-active" : ""}`}>
                <span className="plat-ico"><Icone nom={p.icone} size={18} /></span>
                <span className="plat-texte">
                  <strong><span className="plat-long">{p.label}</span><span className="plat-court">{p.court}</span></strong>
                  <small>{p.sous}</small>
                </span>
              </Link>
            ))}
          </div>
        </nav>
      </header>

      {/* ========== MENU DE L'APPLICATION (téléphone et tablette) ========== */}
      <MenuApp
        ouvert={mobileOpen}
        fermer={() => setMobileOpen(false)}
        liens={NAV_ITEMS}
        logo={site.logo}
        nom={site.nom}
        telephones={site.telephones}
        email={site.email}
        reseaux={site.reseaux}
        estActif={isActive}
      />
    </>
  );
}
