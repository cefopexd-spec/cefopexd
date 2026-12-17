"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useCompteApp } from "@/components/app/CompteApp";
import { enAttente } from "@/lib/pointage-local";
import { synchroniserMaintenant } from "./synchro";

/* =============================================
   ENVOI AUTOMATIQUE DES POINTAGES FAITS SANS INTERNET
   Sur n'importe quelle page du site, dès que la connexion revient.
   Une fois par jour, l'application garde aussi une copie à jour du pointage sans Internet.
   ============================================= */
export default function SyncPointage() {
  const { compte } = useCompteApp();
  const [message, setMessage] = useState("");
  const uid = compte?.statut === "valide" ? compte.id : null;

  useEffect(() => {
    if (!uid) return;
    const envoyer = async () => {
      if (!navigator.onLine || !enAttente(uid).length) return;
      const b = await synchroniserMaintenant(uid);
      if (b.envoyes || b.refuses) {
        setMessage(b.refuses
          ? `${b.envoyes} pointage(s) envoyé(s), ${b.refuses} refusé(s) : voyez la page Pointage.`
          : `${b.envoyes} pointage(s) fait(s) sans Internet envoyé(s) au centre.`);
        setTimeout(() => setMessage(""), 7000);
      }
    };
    envoyer();
    window.addEventListener("online", envoyer);
    return () => window.removeEventListener("online", envoyer);
  }, [uid]);

  // Copie du pointage sans Internet rafraîchie une fois par jour (après les mises à jour du site)
  useEffect(() => {
    if (!uid || !("serviceWorker" in navigator) || !navigator.onLine) return;
    try {
      const jour = new Date().toISOString().slice(0, 10);
      if (localStorage.getItem("cefopexd.sw.garde") === jour) return;
      navigator.serviceWorker.ready.then((sw) => {
        sw.active?.postMessage("cefopexd:garder");
        localStorage.setItem("cefopexd.sw.garde", jour);
      });
    } catch {
      /* stockage indisponible */
    }
  }, [uid]);

  if (!message) return null;
  return (
    <div className="pt-toast" role="status">
      <CheckCircle2 size={18} /> {message}
    </div>
  );
}
