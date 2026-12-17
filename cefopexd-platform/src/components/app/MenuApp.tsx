"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bell, CalendarDays, Star, Tv, ChevronDown, Download, GraduationCap, LayoutDashboard, LogIn, LogOut, Mail, MessageCircle, MessagesSquare,
  Phone, Video, QrCode, UserPlus, UserRound, Users, X,
} from "lucide-react";
import SocialIcons from "@/components/SocialIcons";
import { Icone } from "@/lib/site/icones";
import { nonOptimise } from "@/lib/site/images";
import { roleLabel } from "@/lib/roles";
import type { SiteConfig } from "@/lib/site/types";
import { estPersonnelApp, useCompteApp } from "./CompteApp";

export type LienMenu = { label: string; href: string; icone?: string; children?: { label: string; href: string; icone?: string }[] };

type Props = {
  ouvert: boolean;
  fermer: () => void;
  liens: LienMenu[];
  logo: string;
  nom: string;
  telephones: string[];
  email: string;
  reseaux: SiteConfig["reseaux"];
  estActif: (href: string) => boolean;
};

/* =============================================
   MENU DE L'APPLICATION (téléphone et tablette)
   Profil · raccourcis · rejoindre · découvrir le centre · contact
   ============================================= */
export default function MenuApp({ ouvert, fermer, liens, logo, nom, telephones, email, reseaux, estActif }: Props) {
  const { compte, messages, notifications } = useCompteApp();
  const [deplie, setDeplie] = useState<string | null>(null);

  // Le fond ne défile pas quand le menu est ouvert ; Échap ferme le menu
  useEffect(() => {
    if (!ouvert) return;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const touche = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("keydown", touche);
    return () => { document.body.style.overflow = avant; window.removeEventListener("keydown", touche); };
  }, [ouvert, fermer]);

  const personnel = estPersonnelApp(compte);
  const valide = compte?.statut === "valide";
  const tel = telephones[0] ?? "";

  const raccourcis = [
    // Pointage en premier : ouvre directement la caméra pour scanner le QR code
    ...(valide && (personnel || compte?.role === "apprenant") ? [{ href: "/pointage?scan=1", label: "Pointer", Ico: QrCode, ton: "is-vert is-pointage" }] : []),
    { href: "/messagerie", label: "Chat", Ico: MessageCircle, ton: "is-bleu", badge: messages },
    { href: "/visio", label: "Visio", Ico: Video, ton: "is-rouge" },
    { href: "/classe", label: "Campus", Ico: GraduationCap, ton: "is-vert" },
    { href: "/informations/evenements", label: "Événements", Ico: CalendarDays, ton: "is-orange" },
    { href: "/logiciels", label: "Logiciels", Ico: Download, ton: "is-nuit" },
    { href: "/tv", label: "CeFoPExD TV", Ico: Tv, ton: "is-rouge" },
    { href: "/avis", label: "Avis", Ico: Star, ton: "is-orange" },
    ...(compte ? [{ href: "/mon-espace#notifications", label: "Notifications", Ico: Bell, ton: "is-vert", badge: notifications }] : []),
    ...(personnel ? [{ href: "/gestion", label: "Gestion", Ico: LayoutDashboard, ton: "is-nuit" }] : []),
  ];

  return (
    <>
      <div className={`app-menu-voile ${ouvert ? "is-open" : ""}`} onClick={fermer} aria-hidden />
      <aside className={`app-menu ${ouvert ? "is-open" : ""}`} aria-hidden={!ouvert} aria-label="Menu de l'application" inert={!ouvert}>
        <header className="app-menu-tete">
          <Link href="/" className="app-menu-logo" onClick={fermer} aria-label={`${nom} — Accueil`}>
            <Image src={logo} unoptimized={nonOptimise(logo)} alt={`Logo ${nom}`} fill sizes="150px" style={{ objectFit: "contain", objectPosition: "left center" }} />
          </Link>
          <button type="button" className="app-menu-fermer" onClick={fermer} aria-label="Fermer le menu"><X size={20} /></button>
        </header>

        <div className="app-menu-corps">
          {/* Profil */}
          {compte ? (
            <Link href="/mon-espace" className="app-menu-profil" onClick={fermer}>
              <span className="app-menu-avatar">
                {compte.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={compte.photo} alt="" referrerPolicy="no-referrer" />
                  : <b>{(compte.prenom || "?").charAt(0).toUpperCase()}</b>}
              </span>
              <span>
                <strong>{[compte.prenom, compte.nom].filter(Boolean).join(" ") || "Mon compte"}</strong>
                <small>{compte.statut === "valide" ? roleLabel(compte.role) : compte.complet ? "Compte en attente de validation" : "Profil à compléter"}</small>
              </span>
              <UserRound size={18} />
            </Link>
          ) : (
            <div className="app-menu-invite">
              <strong>Bienvenue au CeFoPExD</strong>
              <small>Connectez-vous pour retrouver votre espace, vos messages et vos cours.</small>
              <div>
                <Link href="/connexion" className="btn-hero-primary btn-sm" onClick={fermer}><LogIn size={16} /> Se connecter</Link>
                <Link href="/rejoindre" className="btn-hero-ghost btn-sm" onClick={fermer}><UserPlus size={16} /> Créer un compte</Link>
              </div>
            </div>
          )}

          {/* Raccourcis de l'application */}
          <nav className="app-menu-tuiles" aria-label="Raccourcis">
            {raccourcis.map(({ href, label, Ico, ton, badge }) => (
              <Link key={href} href={href} className={`app-menu-tuile ${ton}`} onClick={fermer}>
                <span className="app-menu-tuile-ico"><Ico size={22} />{!!badge && <i className="app-badge">{badge > 99 ? "99+" : badge}</i>}</span>
                <span>{label}</span>
              </Link>
            ))}
          </nav>

          {/* Rejoindre */}
          {(!compte || ["visiteur", "membre", "candidat"].includes(compte.role)) && (
            <section className="app-menu-section">
              <h3>Rejoindre le CeFoPExD</h3>
              <Link href="/inscription/formulaire" className="app-menu-lien" onClick={fermer}>
                <span className="app-menu-lien-ico is-rouge"><GraduationCap size={18} /></span>
                <span><strong>Pré-inscription étudiant</strong><small>Dossier étudié avant l&#39;inscription définitive</small></span>
              </Link>
              {compte?.role !== "membre" && (
                <Link href="/adhesion" className="app-menu-lien" onClick={fermer}>
                  <span className="app-menu-lien-ico is-bleu"><Users size={18} /></span>
                  <span><strong>Devenir membre</strong><small>Personnel, professeurs, intervenants, partenaires</small></span>
                </Link>
              )}
            </section>
          )}

          {/* Découvrir le centre (menu du site, géré dans le Studio) */}
          <section className="app-menu-section">
            <h3>Découvrir le centre</h3>
            {liens.map((item) =>
              item.children ? (
                <div key={item.label} className={`app-menu-groupe ${deplie === item.label ? "is-open" : ""}`}>
                  <button type="button" className={`app-menu-lien ${estActif(item.href) ? "is-active" : ""}`} onClick={() => setDeplie(deplie === item.label ? null : item.label)} aria-expanded={deplie === item.label}>
                    <span className="app-menu-lien-ico"><Icone nom={item.icone} size={18} /></span>
                    <span><strong>{item.label}</strong></span>
                    <ChevronDown size={18} className="app-menu-chevron" />
                  </button>
                  {deplie === item.label && (
                    <div className="app-menu-sous">
                      <Link href={item.href} onClick={fermer} className={estActif(item.href) && !item.children.some((c) => estActif(c.href)) ? "is-active" : ""}>Vue d&#39;ensemble</Link>
                      {item.children.map((c) => (
                        <Link key={c.href} href={c.href} onClick={fermer} className={estActif(c.href) ? "is-active" : ""}>{c.label}</Link>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <Link key={item.label} href={item.href} className={`app-menu-lien ${estActif(item.href) ? "is-active" : ""}`} onClick={fermer}>
                  <span className="app-menu-lien-ico"><Icone nom={item.icone} size={18} /></span>
                  <span><strong>{item.label}</strong></span>
                </Link>
              )
            )}
          </section>

          {/* Contact */}
          <section className="app-menu-section">
            <h3>Nous contacter</h3>
            <div className="app-menu-contacts">
              {tel && <a href={`tel:${tel.replace(/\s/g, "")}`}><Phone size={18} /><span>Appeler</span></a>}
              <Link href="/messagerie" className="is-chat" onClick={fermer}><MessagesSquare size={18} /><span>Chat</span></Link>
              {email && <a href={`mailto:${email}`}><Mail size={18} /><span>E-mail</span></a>}
            </div>
            <div className="app-menu-reseaux"><SocialIcons reseaux={reseaux} variant="light" size={16} /></div>
          </section>
        </div>

        <footer className="app-menu-pied">
          <button type="button" className="app-menu-installer" onClick={() => { window.dispatchEvent(new Event("cefopexd:installer")); fermer(); }}>
            <Download size={17} /> Installer l&#39;application
          </button>
          {compte && (
            <form action="/auth/deconnexion" method="post">
              <button type="submit" className="app-menu-deconnexion"><LogOut size={17} /> Se déconnecter</button>
            </form>
          )}
        </footer>
      </aside>
    </>
  );
}
