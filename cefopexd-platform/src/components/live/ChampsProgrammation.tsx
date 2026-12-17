"use client";

import { useRef, useState } from "react";
import { CalendarRange, LocateFixed, Loader2, MapPin } from "lucide-react";
import { lienCarte } from "@/lib/carte";


/* =============================================
   LIEU : saisie libre + « Ma position » (GPS du téléphone ou de l'ordinateur)
   ============================================= */
export function ChampLieu({ defaut }: { defaut?: string | null }) {
  const [lieu, setLieu] = useState(defaut ?? "");
  const [gps, setGps] = useState<"" | "cherche" | "refus">("");
  const position = () => {
    if (!navigator.geolocation) return setGps("refus");
    setGps("cherche");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const coord = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`;
        setLieu((l) => {
          const nom = l.replace(/\s*[—-]?\s*-?\d{1,2}\.\d+,\s*-?\d{1,3}\.\d+\s*$/, "").trim();
          return (nom ? `${nom} — ${coord}` : coord).slice(0, 160);
        });
        setGps("");
      },
      () => setGps("refus"),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const carte = lienCarte(lieu);
  return (
    <div className="field lv-lieu">
      <label htmlFor="lieu-session"><span>Lieu (adresse ou position)</span></label>
      <input id="lieu-session" name="lieu" maxLength={160} value={lieu} onChange={(e) => setLieu(e.target.value)} placeholder="En ligne · Salle B du centre · Lomé, Bè-Kpota…" />
      <div className="lv-lieu-actions">
        <button type="button" className="lv-lieu-btn" onClick={position} disabled={gps === "cherche"}>
          {gps === "cherche" ? <Loader2 size={14} className="spin" /> : <LocateFixed size={14} />} Ma position actuelle
        </button>
        {carte && <a className="lv-lieu-btn" href={carte} target="_blank" rel="noreferrer"><MapPin size={14} /> Voir sur la carte</a>}
      </div>
      {gps === "refus" && <small className="field-hint">Position indisponible : autorisez la localisation, ou écrivez l&#39;adresse.</small>}
    </div>
  );
}

/* =============================================
   PLUSIEURS JOURS : coche en un geste les jours d'un séminaire ou d'une conférence
   ============================================= */
export function JoursRapides() {
  const ref = useRef<HTMLDivElement>(null);
  const cocher = (jours: number[]) => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const repeter = form.querySelector<HTMLInputElement>('input[name="repeter"]');
    if (repeter) repeter.checked = true;
    form.querySelectorAll<HTMLInputElement>('input[name="jours"]').forEach((c) => { c.checked = jours.includes(Number(c.value)); });
    form.querySelector<HTMLInputElement>('input[name="repetition_fin"]')?.focus();
  };
  return (
    <div ref={ref} className="lv-jours-rapides">
      <CalendarRange size={15} />
      <span>Sur plusieurs jours :</span>
      <button type="button" onClick={() => cocher([1, 2, 3, 4, 5, 6, 7])}>Tous les jours</button>
      <button type="button" onClick={() => cocher([1, 2, 3, 4, 5])}>Du lundi au vendredi</button>
      <button type="button" onClick={() => cocher([1, 2, 3, 4, 5, 6])}>Du lundi au samedi</button>
    </div>
  );
}
