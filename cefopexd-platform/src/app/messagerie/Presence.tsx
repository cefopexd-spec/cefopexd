"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/* =============================================
   PRÉSENCE EN LIGNE (Supabase Realtime Presence)
   Chaque personne ouverte sur la messagerie est signalée « en ligne ».
   ============================================= */
const Contexte = createContext<Set<string>>(new Set());
export const useEnLigne = () => useContext(Contexte);

export default function PresenceProvider({ moi, children }: { moi: string; children: React.ReactNode }) {
  const [enLigne, setEnLigne] = useState<Set<string>>(new Set());
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase.channel("cefopexd-en-ligne", { config: { presence: { key: moi } } });
    canal
      .on("presence", { event: "sync" }, () => setEnLigne(new Set(Object.keys(canal.presenceState()))))
      .subscribe((statut) => {
        if (statut === "SUBSCRIBED") canal.track({ depuis: new Date().toISOString() });
      });
    return () => {
      supabase.removeChannel(canal);
    };
  }, [moi]);
  return <Contexte.Provider value={enLigne}>{children}</Contexte.Provider>;
}
