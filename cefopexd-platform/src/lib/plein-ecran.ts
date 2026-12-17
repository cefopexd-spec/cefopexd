"use client";

import { useEffect, useState } from "react";

/* =============================================
   PLEIN ÉCRAN FIABLE (ordinateur, Android, iPhone, application installée)
   1. vrai plein écran du navigateur quand il est permis ;
   2. sinon (iPhone, WebView de l'application) : le lecteur couvre tout l'écran
      par CSS (classe « is-plein »), fond noir, sans la page bleue derrière.
   Sur téléphone, l'écran passe en paysage quand c'est possible.
   ============================================= */
type ElementPE = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type DocumentPE = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };

export const elementPleinEcran = () => {
  const d = document as DocumentPE;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

async function paysage(actif: boolean) {
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void };
  try {
    if (actif && window.matchMedia("(pointer: coarse)").matches) await o.lock?.("landscape");
    else o.unlock?.();
  } catch { /* orientation non verrouillable : sans effet */ }
}

/* Renvoie l'état voulu : « natif » (plein écran du navigateur), « css » (repli) ou « aucun » */
export async function basculerPleinEcran(el: HTMLElement | null, pseudo: boolean): Promise<"natif" | "css" | "aucun"> {
  const d = document as DocumentPE;
  if (elementPleinEcran()) {
    if (d.exitFullscreen) await d.exitFullscreen().catch(() => {});
    else d.webkitExitFullscreen?.();
    void paysage(false);
    return "aucun";
  }
  if (pseudo) { void paysage(false); return "aucun"; }
  const e = el as ElementPE | null;
  if (!e) return "aucun";
  try {
    if (e.requestFullscreen) await e.requestFullscreen({ navigationUI: "hide" });
    else if (e.webkitRequestFullscreen) await e.webkitRequestFullscreen();
    else throw new Error("indisponible");
    void paysage(true);
    return "natif";
  } catch {
    void paysage(true);
    return "css";
  }
}

/* Crochet React : const { plein, css, basculer } = usePleinEcran(refDuLecteur) */
export function usePleinEcran(ref: React.RefObject<HTMLElement | null>) {
  const [mode, setMode] = useState<"natif" | "css" | "aucun">("aucun");
  useEffect(() => {
    const maj = () => setMode((m) => (elementPleinEcran() === ref.current ? "natif" : m === "natif" ? "aucun" : m));
    document.addEventListener("fullscreenchange", maj);
    document.addEventListener("webkitfullscreenchange", maj);
    return () => { document.removeEventListener("fullscreenchange", maj); document.removeEventListener("webkitfullscreenchange", maj); };
  }, [ref]);
  useEffect(() => {
    if (mode !== "css") return;
    document.documentElement.classList.add("pe-actif");
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setMode("aucun"); };
    window.addEventListener("keydown", echap);
    return () => { document.documentElement.classList.remove("pe-actif"); window.removeEventListener("keydown", echap); };
  }, [mode]);
  const basculer = async () => setMode(await basculerPleinEcran(ref.current, mode === "css"));
  return { plein: mode !== "aucun", css: mode === "css", basculer };
}
