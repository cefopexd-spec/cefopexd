import { MessagesSquare, Phone, Users, Video } from "lucide-react";
import { requireProfil, roleActif } from "@/lib/session";
import { chargerMessagerie } from "./donnees";
import ListeConversations from "./ListeConversations";

/* Accueil de la messagerie : liste des discussions */
export default async function MessageriePage() {
  const { supabase, user, profil } = await requireProfil("/messagerie");
  const role = roleActif(profil);
  const [{ personnes, conversations }, { data: filieres }] = await Promise.all([
    chargerMessagerie(supabase, user.id),
    supabase.from("filieres").select("id, nom").order("nom"),
  ]);

  return (
    <div className="chat-main">
      <ListeConversations
        conversations={conversations} personnes={personnes} moi={user.id}
        gereGroupes={!!role && ["dg", "admin", "secretaire", "pedagogique"].includes(role)} filieres={filieres ?? []}
      />
      <section className="chat-empty">
        <MessagesSquare size={42} />
        <h1>Messagerie CeFoPExD</h1>
        <p>Écrivez à tous les membres du centre : direction, administration, professeurs, étudiants et parents. Créez des groupes, envoyez des documents et des cours, des notes vocales, et passez des appels audio ou vidéo.</p>
        <ul className="chat-empty-feats">
          <li><Users size={16} /> Groupes et annonces</li>
          <li><Phone size={16} /> Appels vocaux</li>
          <li><Video size={16} /> Appels vidéo et directs</li>
        </ul>
      </section>
    </div>
  );
}
