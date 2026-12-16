"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/* Recharge la page dès qu'une table change (temps réel Supabase) */
export default function RafraichirEnDirect({ tables, label = "Mise à jour en direct" }: { tables: string[]; label?: string }) {
  const router = useRouter();
  const [vu, setVu] = useState<Date | null>(null);
  const attente = useRef(0);
  const cle = tables.join(",");

  useEffect(() => {
    const supabase = createClient();
    const canal = supabase.channel(`direct-${cle}-${Math.random().toString(36).slice(2)}`);
    for (const table of cle.split(",")) {
      canal.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        window.clearTimeout(attente.current);
        attente.current = window.setTimeout(() => {
          router.refresh();
          setVu(new Date());
        }, 800);
      });
    }
    canal.subscribe();
    return () => {
      window.clearTimeout(attente.current);
      supabase.removeChannel(canal);
    };
  }, [cle, router]);

  return (
    <span className="g-live" title={label}>
      <i aria-hidden /> {label}{vu ? ` · ${vu.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : ""}
    </span>
  );
}
