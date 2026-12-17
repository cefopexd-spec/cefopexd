"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink } from "lucide-react";

type F = { plateforme: string; url: string; libelle: string };

/* Bouton principal adapté à l'appareil du visiteur */
export default function Recommande({ fichiers, nom, web }: { fichiers: F[]; nom: string; web: string }) {
  const [systeme, setSysteme] = useState("");
  useEffect(() => {
    const ua = navigator.userAgent;
    const s = /CrOS/.test(ua) ? "chromebook" : /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "iphone"
      : /windows/i.test(ua) ? "windows" : /mac os/i.test(ua) ? "mac" : /linux/i.test(ua) ? "linux" : "";
    const t = window.setTimeout(() => setSysteme(s), 0);
    return () => window.clearTimeout(t);
  }, []);
  if (!systeme) return null;
  const f = fichiers.find((x) => x.plateforme === systeme);
  const libelles: Record<string, string> = { windows: "Windows", android: "Android", linux: "Linux", chromebook: "Chromebook", iphone: "iPhone / iPad", mac: "macOS" };
  return (
    <div className="lg-recommande">
      {f ? (
        <a href={f.url} className="btn-hero-red" rel="nofollow"><Download size={18} /> Télécharger {nom} pour {libelles[systeme]}</a>
      ) : (
        <Link href={web} className="btn-hero-primary"><ExternalLink size={18} /> Ouvrir {nom} {systeme === "iphone" ? "et l'ajouter à l'écran d'accueil" : "dans le navigateur"}</Link>
      )}
      <small>Appareil détecté : {libelles[systeme] ?? "ordinateur"}</small>
    </div>
  );
}
