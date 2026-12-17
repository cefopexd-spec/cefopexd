"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

/* =============================================
   COMPTE DE L'APPLICATION (partagé par l'en-tête, le menu et la barre du bas)
   - personne connectée : prénom, photo, rôle, statut
   - compteurs : messages non lus et notifications (badges)
   ============================================= */
export type CompteApp = {
  id: string;
  prenom: string;
  nom: string;
  photo: string | null;
  role: string;
  statut: string;
  complet: boolean;
};
type Valeur = {
  pret: boolean;
  compte: CompteApp | null;
  messages: number;
  notifications: number;
  rafraichir: () => void;
};

const Contexte = createContext<Valeur>({ pret: false, compte: null, messages: 0, notifications: 0, rafraichir: () => {} });
export const useCompteApp = () => useContext(Contexte);

const PERSONNEL = ["dg", "fondateur", "principal", "pedagogique", "admin", "secretaire", "comptable", "surveillant", "webmaster", "professeur"];
export const estPersonnelApp = (c: CompteApp | null) => !!c && c.statut === "valide" && PERSONNEL.includes(c.role);

export function FournisseurCompteApp({ children }: { children: ReactNode }) {
  const [pret, setPret] = useState(false);
  const [compte, setCompte] = useState<CompteApp | null>(null);
  const [compteurs, setCompteurs] = useState({ messages: 0, notifications: 0 });
  const [jeton, setJeton] = useState(0);
  const rafraichir = useCallback(() => setJeton((j) => j + 1), []);

  // Session et profil
  useEffect(() => {
    const supabase = createClient();
    let actif = true;
    const charger = async (uid: string | null, meta: Record<string, string> = {}) => {
      if (!uid) {
        if (actif) { setCompte(null); setPret(true); }
        return;
      }
      const { data: p } = await supabase.from("profils").select("prenom, nom, pseudo, photo_url, role, statut, profil_complet").eq("id", uid).maybeSingle();
      if (!actif) return;
      setCompte({
        id: uid,
        prenom: p?.prenom || meta.given_name || p?.pseudo || "",
        nom: p?.nom || meta.family_name || "",
        photo: p?.photo_url || meta.avatar_url || meta.picture || null,
        role: p?.role ?? "visiteur",
        statut: p?.statut ?? "en_attente",
        complet: !!p?.profil_complet,
      });
      setPret(true);
    };
    supabase.auth.getUser().then(({ data }) => charger(data.user?.id ?? null, (data.user?.user_metadata ?? {}) as Record<string, string>));
    const { data: ecoute } = supabase.auth.onAuthStateChange((evenement, session) => {
      if (evenement === "SIGNED_IN" || evenement === "SIGNED_OUT" || evenement === "USER_UPDATED") {
        charger(session?.user?.id ?? null, (session?.user?.user_metadata ?? {}) as Record<string, string>);
      }
    });
    return () => { actif = false; ecoute.subscription.unsubscribe(); };
  }, []);

  // Compteurs : au chargement, toutes les 45 s, au retour sur l'application et à chaque nouveau message
  useEffect(() => {
    if (!compte?.complet) return;
    const supabase = createClient();
    let actif = true;
    const lire = async () => {
      if (document.visibilityState === "hidden") return;
      const { data } = await supabase.rpc("mes_compteurs");
      const c = (data ?? {}) as { messages?: number; notifications?: number };
      if (actif) setCompteurs({ messages: Number(c.messages ?? 0), notifications: Number(c.notifications ?? 0) });
    };
    lire();
    const minuteur = window.setInterval(lire, 45000);
    const visible = () => document.visibilityState === "visible" && lire();
    document.addEventListener("visibilitychange", visible);
    const canal = supabase
      .channel(`compteurs-${compte.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `destinataire_id=eq.${compte.id}` }, lire)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, lire)
      .subscribe();
    return () => {
      actif = false;
      window.clearInterval(minuteur);
      document.removeEventListener("visibilitychange", visible);
      supabase.removeChannel(canal);
    };
  }, [compte?.id, compte?.complet, jeton]);

  return (
    <Contexte.Provider value={{ pret, compte, messages: compte?.complet ? compteurs.messages : 0, notifications: compte?.complet ? compteurs.notifications : 0, rafraichir }}>
      {children}
    </Contexte.Provider>
  );
}
