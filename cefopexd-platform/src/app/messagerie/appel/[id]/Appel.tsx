"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneOff } from "lucide-react";
import Salle from "@/components/visio/Salle";
import { createClient } from "@/lib/supabase/client";

/* =============================================
   APPEL EN COURS : l'appelant patiente pendant la sonnerie (45 s),
   les autres membres rejoignent en acceptant l'appel.
   ============================================= */
export default function Appel({ id, type, statut: statutInitial, appelant, titre, nom, retour }: {
  id: string; type: "audio" | "video"; statut: string; appelant: boolean; titre: string; nom: string; retour: string;
}) {
  const router = useRouter();
  const [statut, setStatut] = useState(statutInitial);
  const supabase = useRef(createClient());

  // Suivi du statut de l'appel (réponse, refus, fin)
  useEffect(() => {
    const s = supabase.current;
    const canal = s.channel(`appel-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "appels", filter: `id=eq.${id}` }, (p) => setStatut((p.new as { statut: string }).statut))
      .subscribe();
    // Celui qui ouvre l'appel sans l'avoir lancé y répond
    if (!appelant && statutInitial === "sonnerie") s.from("appels").update({ statut: "en_cours" }).eq("id", id).then(() => {});
    return () => {
      s.removeChannel(canal);
    };
  }, [id, appelant, statutInitial]);

  // Sans réponse au bout de 45 secondes : appel manqué
  useEffect(() => {
    if (!appelant || statut !== "sonnerie") return;
    const t = window.setTimeout(() => {
      supabase.current.from("appels").update({ statut: "manque" }).eq("id", id).eq("statut", "sonnerie").then(() => {});
    }, 45000);
    return () => window.clearTimeout(t);
  }, [appelant, statut, id]);

  if (["termine", "manque", "refuse"].includes(statut)) {
    return (
      <div className="vz-page">
        <div className="vz-etat">
          <PhoneOff size={36} />
          <p>{statut === "refuse" ? "Appel refusé." : statut === "manque" ? "Pas de réponse." : "Appel terminé."}</p>
          <Link href={retour} className="btn-hero-primary btn-sm">Retour à la discussion</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="vz-page">
      {appelant && statut === "sonnerie" && (
        <div className="vz-sonnerie"><span className="vz-pulse" /> Appel de {titre}… </div>
      )}
      <Salle
        directement
        infos={{ mode: "appel", id, titre, nom, membre: true, retour, video: type === "video" }}
        onFin={() => router.push(retour)}
      />
    </div>
  );
}
