"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Badge } from "@/lib/badges-gestion";
import { marquerLuesRubrique } from "./notifications/actions";
import {
  BarChart3, BookOpen, CalendarCheck, ClipboardList, FileText, GraduationCap,
  CalendarClock, FolderOpen, MonitorPlay, QrCode, ScanLine, Video, History, LayoutDashboard, Megaphone, Menu, MessageSquare, MessagesSquare, Palette, Search, Banknote, UserRound, ShieldCheck, Users, X, LineChart, Star, Tv, Download, UserCheck, BookUser, DoorOpen } from "lucide-react";

const ICONES: Record<string, typeof LayoutDashboard> = {
  tableau: LayoutDashboard,
  recherche: Search,
  site: Palette,
  profil: UserRound,
  paiements: Banknote,
  demandes: CalendarClock,
  documents: FolderOpen,
  messagerie: MessagesSquare,
  comptes: ShieldCheck,
  inscriptions: ClipboardList,
  apprenants: GraduationCap,
  professeurs: Users,
  filieres: BookOpen,
  presences: CalendarCheck,
  publications: Megaphone,
  messages: MessageSquare,
  rapports: FileText,
  journal: History,
  statistiques: LineChart,
  avis: Star,
  tv: Tv,
  logiciels: Download,
  validations: UserCheck,
  registre: BookUser,
  pointage: QrCode,
  visiteurs: DoorOpen,
  classes: MonitorPlay,
  monpointage: ScanLine,
  classe: Video,
};

/* Tables dont un changement peut faire apparaître une action à traiter */
const TABLES_SUIVIES = ["inscriptions", "demandes", "profils", "publications", "rapports"];

/* Menu latéral de l'espace de gestion (repliable sur mobile), avec les compteurs rouges
   des actions à traiter et des notifications, mis à jour en direct */
export default function GestionNav({ liens, badges, uid }: { liens: { key: string; label: string; href: string }[]; badges: Record<string, Badge>; uid: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const attente = useRef(0);
  const actif = (href: string) => (href === "/gestion" ? pathname === "/gestion" : pathname === href || pathname.startsWith(`${href}/`));
  const total = Object.values(badges).reduce((t, b) => t + b.n, 0);

  // Temps réel : une nouvelle notification ou une nouvelle demande met les compteurs à jour
  useEffect(() => {
    const supabase = createClient();
    const rafraichir = () => {
      window.clearTimeout(attente.current);
      attente.current = window.setTimeout(() => router.refresh(), 1000);
    };
    const canal = supabase
      .channel(`menu-gestion-${uid}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `destinataire_id=eq.${uid}` }, rafraichir);
    for (const table of TABLES_SUIVIES) canal.on("postgres_changes", { event: "*", schema: "public", table }, rafraichir);
    canal.subscribe();
    // Filet de sécurité : relecture toutes les 60 s quand la page est visible
    const minuterie = window.setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60000);
    const auRetour = () => { if (document.visibilityState === "visible") rafraichir(); };
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      window.clearTimeout(attente.current);
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", auRetour);
      supabase.removeChannel(canal);
    };
  }, [uid, router]);

  // Rubrique ouverte : ses notifications sont considérées comme vues
  const ouverte = liens.filter((l) => actif(l.href)).sort((a, b) => b.href.length - a.href.length)[0];
  const aMarquer = ouverte && (badges[ouverte.key]?.nonLues ?? 0) > 0 ? ouverte.href : null;
  useEffect(() => {
    if (aMarquer) void marquerLuesRubrique(aMarquer);
  }, [aMarquer]);

  const titre = (b: Badge | undefined) => {
    if (!b) return undefined;
    const p: string[] = [];
    if (b.aTraiter) p.push(`${b.aTraiter} à traiter`);
    if (b.nonLues) p.push(`${b.nonLues} notification(s) non lue(s)`);
    return p.join(" · ");
  };

  return (
    <>
      <button type="button" className="g-nav-toggle" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
        {ouvert ? <X size={18} /> : <Menu size={18} />} Rubriques
        {total > 0 && <i className="g-nav-badge">{total > 99 ? "99+" : total}</i>}
      </button>
      <nav className={`g-nav ${ouvert ? "is-open" : ""}`} aria-label="Rubriques de gestion">
        {liens.map(({ key, label, href }) => {
          const Icone = ICONES[key] ?? BarChart3;
          const b = badges[key];
          return (
            <Link key={key} href={href} className={`${actif(href) ? "is-active" : ""} ${b ? "a-traiter" : ""}`} onClick={() => setOuvert(false)} title={titre(b)}>
              <Icone size={17} /> <span className="g-nav-label">{label}</span>
              {b && <i className={`g-nav-badge ${b.aTraiter ? "" : "is-notif"}`} aria-label={titre(b)}>{b.n > 99 ? "99+" : b.n}</i>}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
