"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { evenementLogiciel, idAppareil, sourceAppareil } from "@/lib/mesure";

/* =============================================
   STATISTIQUES DE FRÉQUENTATION : pages vues, visiteurs, apprenants, personnel,
   application installée et logiciels CeFoPExD (installations et utilisation)
   ============================================= */
export default function VisiteTracker() {
  const chemin = usePathname();

  useEffect(() => {
    if (!chemin || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
    if (chemin.startsWith("/live-camera")) return;
    const visiteur = idAppareil();
    if (!visiteur) return;
    const { source, appareil } = sourceAppareil();
    let referent = "";
    try { referent = document.referrer && new URL(document.referrer).host !== location.host ? new URL(document.referrer).host : ""; } catch { /* ignoré */ }
    createClient().rpc("enregistrer_visite", { p_visiteur: visiteur, p_chemin: chemin, p_source: source, p_appareil: appareil, p_referent: referent }).then(() => {});
  }, [chemin]);

  // Une fois par chargement : installations et ouvertures des applications
  useEffect(() => {
    const { source, plateforme } = sourceAppareil();
    const version = navigator.userAgent.match(/CeFoPExDLive\/([\d.]+)/)?.[1] ?? "";
    if (source === "android" || source === "bureau") {
      const p = source === "android" ? (plateforme === "chromebook" ? "chromebook" : "android") : plateforme;
      evenementLogiciel("cefopexd-live", p, "installation", version);
      evenementLogiciel("cefopexd-live", p, "ouverture", version);
    } else if (source === "application") {
      evenementLogiciel("cefopexd", plateforme, "installation");
      evenementLogiciel("cefopexd", plateforme, "ouverture");
    }
    const installee = () => evenementLogiciel("cefopexd", sourceAppareil().plateforme, "installation");
    window.addEventListener("appinstalled", installee);
    return () => window.removeEventListener("appinstalled", installee);
  }, []);
  return null;
}
