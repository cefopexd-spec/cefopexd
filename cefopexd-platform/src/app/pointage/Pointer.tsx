"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, ScanLine } from "lucide-react";
import ScanneurQR from "@/components/qr/ScanneurQR";
import ResultatPointageCarte from "./ResultatPointage";
import { pointerMoi, type ResultatPointage } from "./actions";

/* Position du téléphone (si la direction exige le pointage sur place) */
function position(): Promise<{ lat: number | null; lng: number | null }> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok({ lat: null, lng: null });
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => ok({ lat: null, lng: null }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

/* =============================================
   POINTER : scan du QR de la borne avec le téléphone
   - jeton fourni (page /pointage/scan) : pointage immédiat
   - sinon : scanneur intégré
   ============================================= */
export default function Pointer({ jeton, geo }: { jeton?: string; geo: boolean }) {
  const router = useRouter();
  const [etat, setEtat] = useState<"attente" | "scan" | "envoi" | "fini">(jeton ? "envoi" : "attente");
  const [resultat, setResultat] = useState<ResultatPointage | null>(null);
  const [erreur, setErreur] = useState("");
  const lance = useRef(false);

  const envoyer = useCallback(async (valeur: string) => {
    setEtat("envoi");
    setErreur("");
    const { lat, lng } = geo ? await position() : { lat: null, lng: null };
    const r = await pointerMoi(valeur, lat, lng, navigator.userAgent);
    if (r.ok) {
      setResultat(r.ok);
      navigator.vibrate?.(r.ok.action === "deja" ? 60 : [80, 60, 80]);
    } else setErreur(r.erreur ?? "Pointage impossible.");
    setEtat("fini");
    router.refresh();
  }, [geo, router]);

  useEffect(() => {
    if (jeton && !lance.current) {
      lance.current = true;
      envoyer(jeton);
    }
  }, [jeton, envoyer]);

  return (
    <div className="pt-pointer">
      {etat === "envoi" && (
        <div className="pt-result is-info" role="status">
          <Loader2 size={40} className="spin" />
          <strong>Pointage en cours…</strong>
          {geo && <p><MapPin size={14} /> Vérification de votre position au centre.</p>}
        </div>
      )}
      {etat === "fini" && <ResultatPointageCarte r={resultat} erreur={erreur} />}
      {etat === "scan" && <ScanneurQR onCode={envoyer} />}
      {etat !== "scan" && etat !== "envoi" && (
        <button type="button" className="btn-hero-primary pt-scan-btn" onClick={() => setEtat("scan")}>
          <ScanLine size={20} /> {etat === "fini" ? "Scanner à nouveau" : "Scanner le QR code de la borne"}
        </button>
      )}
      {etat === "scan" && (
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => setEtat("attente")}>Annuler</button>
      )}
      <p className="pt-hint">
        À l&#39;arrivée comme au départ, scannez le QR code affiché à l&#39;entrée du centre, avec l&#39;appareil photo du téléphone ou avec le bouton ci-dessus.
      </p>
    </div>
  );
}
