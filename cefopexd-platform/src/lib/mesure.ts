"use client";

import { createClient } from "@/lib/supabase/client";

/* =============================================
   MESURE D'AUDIENCE DU CEFOPEXD (sans service extérieur)
   Identifiant anonyme de l'appareil, source (site, application installée, logiciels),
   type d'appareil. La catégorie (visiteur, apprenant, personnel…) est calculée par la base.
   ============================================= */
const CLE = "cefopexd-appareil";

export function idAppareil() {
  try {
    let id = localStorage.getItem(CLE);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
      localStorage.setItem(CLE, id);
    }
    return id;
  } catch {
    return "";
  }
}

export function sourceAppareil(): { source: "web" | "application" | "android" | "bureau"; appareil: "mobile" | "tablette" | "ordinateur"; plateforme: string } {
  const ua = navigator.userAgent;
  const source = /CeFoPExDLive\/[\d.]+ \(Android\)/.test(ua) ? "android"
    : /CeFoPExDLive\/[\d.]+ \(Bureau\)/.test(ua) ? "bureau"
    : window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone ? "application"
    : "web";
  const tablette = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const appareil = tablette ? "tablette" : /Mobi|iPhone|Android/i.test(ua) ? "mobile" : "ordinateur";
  const plateforme = /CrOS/.test(ua) ? "chromebook" : /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iphone"
    : /Windows/.test(ua) ? "windows" : /Macintosh/.test(ua) ? "mac" : /Linux/.test(ua) ? "linux" : "web";
  return { source, appareil, plateforme };
}

export function evenementLogiciel(logiciel: "cefopexd-live" | "cefopexd", plateforme: string, type: "telechargement" | "installation" | "ouverture", version = "") {
  createClient().rpc("enregistrer_evenement_logiciel", {
    p_logiciel: logiciel, p_plateforme: plateforme, p_type: type, p_visiteur: idAppareil() || null, p_version: version || null,
  }).then(() => {});
}
