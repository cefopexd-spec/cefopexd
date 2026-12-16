"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Phone, PhoneOff, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AppelEntrant = { id: string; type: "audio" | "video"; lance_par: string; conversation_id: string; statut: string; debut: string };

/* Sonnerie (Web Audio) : deux tonalités répétées */
function sonner() {
  try {
    const ctx = new AudioContext();
    let arret = false;
    const bip = () => {
      if (arret) return;
      for (const [f, t] of [[880, 0], [660, 0.25]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.24);
      }
      window.setTimeout(bip, 1800);
    };
    bip();
    return () => {
      arret = true;
      ctx.close().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

/* =============================================
   APPELS ENTRANTS — actif sur toutes les pages pour les membres connectés
   ============================================= */
export default function AppelsEntrants() {
  const router = useRouter();
  const pathname = usePathname();
  const [moi, setMoi] = useState<string | null>(null);
  const [appel, setAppel] = useState<AppelEntrant | null>(null);
  const [appelant, setAppelant] = useState("");
  const arreterSon = useRef<(() => void) | null>(null);
  const supabase = useRef(createClient());

  useEffect(() => {
    supabase.current.auth.getUser().then(({ data }) => setMoi(data.user?.id ?? null));
    const { data } = supabase.current.auth.onAuthStateChange((_e, s) => setMoi(s?.user?.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!moi) return;
    const s = supabase.current;
    const canal = s.channel(`appels-entrants-${moi}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "appels" }, async (p) => {
        const a = p.new as AppelEntrant;
        if (a.lance_par === moi || a.statut !== "sonnerie") return;
        const { data } = await s.rpc("annuaire");
        const qui = ((data ?? []) as { id: string; prenom: string | null; nom: string | null; pseudo: string }[]).find((x) => x.id === a.lance_par);
        const { data: conv } = await s.from("conversations").select("titre, type").eq("id", a.conversation_id).maybeSingle();
        const nom = qui ? [qui.prenom, qui.nom].filter(Boolean).join(" ") || qui.pseudo : "Un membre";
        setAppelant(conv?.type === "groupe" && conv.titre ? `${nom} · ${conv.titre}` : nom);
        setAppel(a);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "appels" }, (p) => {
        const a = p.new as AppelEntrant;
        setAppel((actuel) => (actuel?.id === a.id && a.statut !== "sonnerie" ? null : actuel));
      })
      .subscribe();
    return () => {
      s.removeChannel(canal);
    };
  }, [moi]);

  // Sonnerie + vibration + notification système tant que l'appel sonne
  useEffect(() => {
    if (!appel) {
      arreterSon.current?.();
      arreterSon.current = null;
      return;
    }
    arreterSon.current = sonner();
    navigator.vibrate?.([400, 200, 400, 200, 400]);
    if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
      new Notification(appel.type === "video" ? "Appel vidéo entrant" : "Appel vocal entrant", { body: appelant, icon: "/icons/icon-192.png" });
    }
    const fin = window.setTimeout(() => setAppel(null), 45000);
    return () => {
      window.clearTimeout(fin);
      arreterSon.current?.();
      arreterSon.current = null;
    };
  }, [appel, appelant]);

  if (!appel || pathname?.startsWith(`/messagerie/appel/${appel.id}`)) return null;

  const repondre = () => {
    const id = appel.id;
    setAppel(null);
    router.push(`/messagerie/appel/${id}?type=${appel.type}`);
  };
  const refuser = async () => {
    const a = appel;
    setAppel(null);
    const { data: conv } = await supabase.current.from("conversations").select("type").eq("id", a.conversation_id).maybeSingle();
    if (conv?.type === "direct") await supabase.current.from("appels").update({ statut: "refuse" }).eq("id", a.id);
  };

  return (
    <div className="appel-entrant" role="alertdialog" aria-label="Appel entrant">
      <span className="vz-pulse" />
      <div>
        <small>{appel.type === "video" ? "Appel vidéo entrant" : "Appel vocal entrant"}</small>
        <strong>{appelant}</strong>
      </div>
      <button type="button" className="appel-btn is-ko" onClick={refuser} aria-label="Refuser"><PhoneOff size={20} /></button>
      <button type="button" className="appel-btn is-ok" onClick={repondre} aria-label="Répondre">{appel.type === "video" ? <Video size={20} /> : <Phone size={20} />}</button>
    </div>
  );
}
