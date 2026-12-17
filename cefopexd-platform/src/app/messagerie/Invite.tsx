import Link from "next/link";
import { Headset, LogIn, Mail, MessagesSquare, Phone, UserPlus, Users, Video } from "lucide-react";
import { getSite } from "@/lib/site";

/* =============================================
   MESSAGERIE — page d'accueil pour les visiteurs non connectés
   Tout le monde peut écrire au centre : il suffit d'un compte (Google ou e-mail).
   ============================================= */
export default async function MessagerieInvite() {
  const { contact } = await getSite();
  const tel = contact.telephones[0] ?? "";
  return (
    <div className="chat-invite">
      <div className="chat-invite-card">
        <span className="chat-invite-ico"><MessagesSquare size={34} /></span>
        <h1>CeFoPExD Chat</h1>
        <p className="chat-invite-slogan">La messagerie du CeFoPExD</p>
        <p>
          Posez vos questions à l&#39;accueil, échangez avec les professeurs et les autres membres, recevez les annonces
          et rejoignez les appels et directs du centre.
        </p>
        <ul className="chat-invite-feats">
          <li><Headset size={18} /><span><strong>Accueil & secrétariat</strong>Réponse de l&#39;équipe du centre</span></li>
          <li><Users size={18} /><span><strong>Groupes & annonces</strong>Filières, personnel, événements</span></li>
          <li><Video size={18} /><span><strong>Appels & directs</strong>Audio, vidéo et visioconférences</span></li>
        </ul>
        <div className="chat-invite-actions">
          <Link href="/connexion?next=/messagerie" className="btn-hero-primary"><LogIn size={18} /> Se connecter</Link>
          <Link href="/rejoindre?next=/messagerie" className="btn-hero-ghost"><UserPlus size={18} /> Créer un compte gratuit</Link>
        </div>
        <div className="chat-invite-direct">
          <span>Ou contactez-nous directement :</span>
          <div>
            {tel && <a href={`tel:${tel.replace(/\s/g, "")}`}><Phone size={16} /> {tel}</a>}
            {contact.email && <a href={`mailto:${contact.email}`}><Mail size={16} /> E-mail</a>}
          </div>
        </div>
      </div>
    </div>
  );
}
