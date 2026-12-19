"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Download, Share, SquarePlus, X, EllipsisVertical, Menu } from "lucide-react";

/* =============================================
   APPLICATION INSTALLABLE — sur tous les navigateurs
   - enregistre le service worker
   - Chrome / Edge / Opera / Samsung (Android, ordinateur) : bouton « Installer »
   - iPhone / iPad (Safari, Chrome, Edge, Firefox) : guide « Partager → Sur l'écran d'accueil »
   - autres navigateurs : instructions du menu du navigateur
   L'invitation revient à chaque nouvelle visite tant que l'application n'est
   pas installée (fermée = masquée seulement jusqu'à la fin de la visite).
   Jamais affichée dans l'application installée ni dans les logiciels CeFoPExD.
   ============================================= */
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Navigateur = "ios" | "samsung" | "firefox-android" | "firefox" | "safari-mac" | "android" | "ordinateur";

const CLE = "cefopexd-install-ferme";

function estInstallee() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    !!(navigator as { standalone?: boolean }).standalone ||
    /CeFoPExDLive/i.test(navigator.userAgent)
  );
}

function detecter(): Navigateur {
  const ua = navigator.userAgent;
  const ipadBureau = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/i.test(ua) || ipadBureau) return "ios";
  if (/SamsungBrowser/i.test(ua)) return "samsung";
  if (/Android/i.test(ua) && /Firefox/i.test(ua)) return "firefox-android";
  if (/Firefox/i.test(ua)) return "firefox";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Edg/.test(ua)) return "safari-mac";
  if (/Android/i.test(ua)) return "android";
  return "ordinateur";
}

export default function AppInstall() {
  const chemin = usePathname() ?? "/";
  const live = chemin.startsWith("/visio");
  const nom = live ? "CeFoPExD Visio" : "CeFoPExD";
  const icone = live ? "/live/cefolive-192.png" : "/icons/icon-192.png";

  const [invite, setInvite] = useState<BeforeInstallPromptEvent | null>(null);
  const [nav, setNav] = useState<Navigateur>("ordinateur");
  const [visible, setVisible] = useState(false);
  const [dejaInstallee, setDejaInstallee] = useState(false);

  // Bouton « Installer l'application » du menu : rouvre l'invitation à la demande
  useEffect(() => {
    const ouvrir = () => {
      setDejaInstallee(estInstallee());
      setNav(detecter());
      setVisible(true);
    };
    window.addEventListener("cefopexd:installer", ouvrir);
    return () => window.removeEventListener("cefopexd:installer", ouvrir);
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (estInstallee()) return;
    let ferme = false;
    try { ferme = sessionStorage.getItem(CLE) === "1"; } catch { /* stockage indisponible */ }

    const surInvite = (e: Event) => {
      e.preventDefault();
      setInvite(e as BeforeInstallPromptEvent);
      if (!ferme) setVisible(true);
    };
    const surInstallee = () => { setVisible(false); setInvite(null); };
    window.addEventListener("beforeinstallprompt", surInvite);
    window.addEventListener("appinstalled", surInstallee);

    // Navigateurs sans bouton d'installation automatique : on invite quand même
    const t = ferme ? undefined : setTimeout(() => { setNav(detecter()); setVisible(true); }, 3500);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", surInvite);
      window.removeEventListener("appinstalled", surInstallee);
    };
  }, []);

  const fermer = () => {
    setVisible(false);
    try { sessionStorage.setItem(CLE, "1"); } catch { /* stockage indisponible */ }
  };

  const installer = async () => {
    if (!invite) return;
    await invite.prompt();
    const choix = await invite.userChoice;
    setInvite(null);
    if (choix.outcome === "accepted") setVisible(false);
  };

  // Jamais pendant une réunion ni sur une caméra de salle
  if (!visible || chemin.startsWith("/live-camera") || /^\/classe\/[^/]+\/salle/.test(chemin) || chemin.startsWith("/messagerie/appel/")) return null;
  // Jamais pendant une inscription, une connexion ou l'entrée dans une réunion : rien ne doit gêner le formulaire
  if (/^\/(rejoindre|inscription|connexion|adhesion|mon-compte|auth|mot-de-passe|visio\/rejoindre|visiteur)(\/|$)/.test(chemin)) return null;

  // iPhone / iPad : guide pas à pas en panneau
  if (nav === "ios" && !dejaInstallee) {
    return (
      <div className="install-sheet" role="dialog" aria-label={`Installer ${nom} sur l'iPhone`}>
        <div className="install-sheet-carte">
          <button type="button" className="install-close" onClick={fermer} aria-label="Fermer"><X size={18} /></button>
          <span className="install-sheet-icone"><Image src={icone} alt="" fill sizes="64px" /></span>
          <strong>Installez l&#39;application {nom}</strong>
          <p>Ajoutez-la à votre écran d&#39;accueil : elle s&#39;ouvre en plein écran avec son menu, comme une vraie application.</p>
          <ol className="install-etapes">
            <li><span className="install-num">1</span> Touchez <b className="install-pastille"><Share size={15} /> Partager</b> en bas de l&#39;écran (ou en haut sur iPad)</li>
            <li><span className="install-num">2</span> Choisissez <b className="install-pastille"><SquarePlus size={15} /> Sur l&#39;écran d&#39;accueil</b></li>
            <li><span className="install-num">3</span> Touchez <b>Ajouter</b> : l&#39;icône {nom} apparaît sur votre écran</li>
          </ol>
          <button type="button" className="install-sheet-ok" onClick={fermer}>J&#39;ai compris</button>
        </div>
      </div>
    );
  }

  const consigne = () => {
    if (dejaInstallee) return <span>L&#39;application est déjà installée sur cet appareil.</span>;
    if (invite) return <span>Accès direct depuis votre écran d&#39;accueil, avec son menu, comme une vraie application.</span>;
    switch (nav) {
      case "samsung":
        return <span>Touchez <Menu size={13} aria-label="Menu" /> puis « Ajouter la page à » → « Écran d&#39;accueil ».</span>;
      case "firefox-android":
        return <span>Touchez <EllipsisVertical size={13} aria-label="Menu" /> puis « Installer » ou « Ajouter à l&#39;écran d&#39;accueil ».</span>;
      case "firefox":
        return <span>Ouvrez ce site dans Chrome ou Edge pour l&#39;installer, ou <Link href="/logiciels">téléchargez le logiciel CeFoPExD</Link>.</span>;
      case "safari-mac":
        return <span>Menu « Fichier » puis « Ajouter au Dock ».</span>;
      case "android":
        return <span>Touchez <EllipsisVertical size={13} aria-label="Menu" /> puis « Installer l&#39;application » ou « Ajouter à l&#39;écran d&#39;accueil ».</span>;
      default:
        return <span>Cliquez sur l&#39;icône d&#39;installation dans la barre d&#39;adresse, ou menu ⋮ → « Installer {nom} ».</span>;
    }
  };

  return (
    <div className="install-banner" role="dialog" aria-label={`Installer l'application ${nom}`}>
      <span className="install-icon"><Image src={icone} alt="" fill sizes="44px" /></span>
      <div className="install-text">
        <strong>Installer l&#39;application {nom}</strong>
        {consigne()}
      </div>
      {invite && (
        <button type="button" className="btn-hero-primary btn-sm" onClick={installer}><Download size={15} /> Installer</button>
      )}
      <button type="button" className="install-close" onClick={fermer} aria-label="Fermer"><X size={16} /></button>
    </div>
  );
}
