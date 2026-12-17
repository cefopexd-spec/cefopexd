import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSession, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";
import PresenceProvider from "./Presence";
import MessagerieInvite from "./Invite";
import { LogoCefoChat } from "@/components/marques/Logos";

export const metadata: Metadata = {
  title: { default: "CeFoPExD Chat", template: "%s | CeFoPExD Chat" },
  description: "CeFoPExD Chat, la messagerie du CeFoPExD : discussions, groupes, pièces jointes, appels audio et vidéo.",
  robots: { index: false, follow: false },
};

/* =============================================
   CEFOCHAT — la messagerie du CeFoPExD, plein écran comme une application.
   Ouverte à tous : visiteurs (page d'accueil), membres, étudiants, personnel.
   ============================================= */
export default async function MessagerieLayout({ children }: { children: React.ReactNode }) {
  const { user, profil } = await getSession();
  if (user && !profil?.profil_complet) redirect("/rejoindre?next=/messagerie");
  const role = roleActif(profil);
  const retour = role && ROLES_PERSONNEL.includes(role) ? "/gestion" : user ? "/mon-espace" : "/";

  return (
    <div className="chat-app">
      <header className="chat-app-bar">
        <Link href={retour} className="chat-app-back" aria-label="Retour"><ArrowLeft size={18} /></Link>
        <LogoCefoChat taille={34} className="chat-app-marque" />
        <span className="chat-app-titre"><strong>CeFoPExD Chat</strong><small>La messagerie du CeFoPExD</small></span>
      </header>
      {user ? <PresenceProvider moi={user.id}>{children}</PresenceProvider> : <MessagerieInvite />}
    </div>
  );
}
