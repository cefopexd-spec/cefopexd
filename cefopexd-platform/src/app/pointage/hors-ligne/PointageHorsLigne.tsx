"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import Pointer from "../Pointer";

/* Le jeton du QR (lien …/pointage/scan?c=…) est repris de l'adresse ; la carte vient du téléphone */
export default function PointageHorsLigne() {
  const [pret, setPret] = useState<{ jeton?: string; scan: boolean } | null>(null);
  const [enLigne, setEnLigne] = useState(true);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    Promise.resolve().then(() => {
      setPret({ jeton: q.get("c") || undefined, scan: q.get("scan") === "1" });
      setEnLigne(navigator.onLine);
    });
    const maj = () => setEnLigne(navigator.onLine);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  return (
    <div className="pt-page pt-page-scan">
      <div className="pt-reseau">
        <WifiOff size={18} />
        <span>{enLigne ? "Mode sans Internet : le site du centre ne répond pas. Le pointage fonctionne quand même et sera envoyé dès qu'il répondra." : "Pas de connexion Internet : le pointage fonctionne quand même, il sera envoyé plus tard."}</span>
      </div>
      {pret && <Pointer jeton={pret.jeton} geo={false} autoScan={pret.scan} />}
      <Link href="/pointage" className="g-link-btn">Revenir au pointage en ligne</Link>
    </div>
  );
}
