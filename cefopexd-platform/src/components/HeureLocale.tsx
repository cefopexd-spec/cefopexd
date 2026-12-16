"use client";

import { useEffect, useState } from "react";

/* =============================================
   HEURE DANS LE FUSEAU DE LA PERSONNE QUI REGARDE
   (un professeur à Berlin et un apprenant à Lomé voient chacun leur heure)
   ============================================= */
export default function HeureLocale({ iso, format = "complet", avecLome = false }: { iso: string; format?: "complet" | "heure" | "jour"; avecLome?: boolean }) {
  const [texte, setTexte] = useState(() => formater(iso, format, "Africa/Lome"));
  const [fuseau, setFuseau] = useState("Africa/Lome");
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lome";
    setFuseau(tz);
    setTexte(formater(iso, format, tz));
  }, [iso, format]);
  const different = avecLome && fuseau !== "Africa/Lome" && formater(iso, "heure", fuseau) !== formater(iso, "heure", "Africa/Lome");
  return (
    <time dateTime={iso} title={`Heure de Lomé : ${formater(iso, "complet", "Africa/Lome")}`}>
      {texte}
      {different && <small className="heure-lome"> ({formater(iso, "heure", "Africa/Lome")} à Lomé)</small>}
    </time>
  );
}

function formater(iso: string, format: string, timeZone: string) {
  const d = new Date(iso);
  if (format === "heure") return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone });
  if (format === "jour") return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone });
  return d.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
}

/* Compte à rebours jusqu'au début */
export function CompteARebours({ iso }: { iso: string }) {
  const [reste, setReste] = useState<number | null>(null);
  useEffect(() => {
    const maj = () => setReste(new Date(iso).getTime() - Date.now());
    maj();
    const t = window.setInterval(maj, 1000);
    return () => window.clearInterval(t);
  }, [iso]);
  if (reste === null) return null;
  if (reste <= 0) return <span className="cv-countdown is-now">C&#39;est l&#39;heure !</span>;
  const j = Math.floor(reste / 86400000);
  const h = Math.floor((reste % 86400000) / 3600000);
  const m = Math.floor((reste % 3600000) / 60000);
  const s = Math.floor((reste % 60000) / 1000);
  return <span className="cv-countdown">Début dans {j > 0 ? `${j} j ` : ""}{h > 0 || j > 0 ? `${h} h ` : ""}{m} min {j === 0 ? `${String(s).padStart(2, "0")} s` : ""}</span>;
}

/* Champ date + heure saisi dans le fuseau du navigateur, envoyé en UTC */
export function ChampDateHeure({ name, defaut, label }: { name: string; defaut?: string | null; label: string }) {
  const [local, setLocal] = useState("");
  const [fuseau, setFuseau] = useState("");
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setFuseau(tz);
    const d = defaut ? new Date(defaut) : new Date(Date.now() + 60 * 60 * 1000);
    if (!defaut) d.setMinutes(0, 0, 0);
    const p = (n: number) => String(n).padStart(2, "0");
    setLocal(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`);
  }, [defaut]);
  const iso = local ? new Date(local).toISOString() : "";
  return (
    <label className="field">
      <span>{label}</span>
      <input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} required />
      <input type="hidden" name={name} value={iso} />
      <input type="hidden" name="fuseau" value={fuseau} />
      <small className="field-hint">Heure de votre appareil ({fuseau || "…"}). Chaque participant la verra dans son propre fuseau.</small>
    </label>
  );
}
