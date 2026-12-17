import Link from "next/link";
import { redirect } from "next/navigation";
import { MessagesSquare, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from "lucide-react";
import { getSession } from "@/lib/session";
import { chargerMessagerie } from "../donnees";
import { Avatar } from "../ListeConversations";
import { rappeler } from "../actions";

export const metadata = { title: "Appels" };

/* =============================================
   CEFOCHAT — HISTORIQUE DES APPELS (audio et vidéo)
   entrants, sortants, manqués ; rappel en un geste
   ============================================= */
export default async function AppelsPage() {
  const { supabase, user, profil } = await getSession();
  if (!user || !profil) redirect("/connexion?next=/messagerie/appels");
  const [{ conversations, parId }, { data: appels }] = await Promise.all([
    chargerMessagerie(supabase, user.id),
    supabase.from("appels").select("id, conversation_id, type, statut, lance_par, debut, repondu_le, fin").order("debut", { ascending: false }).limit(120),
  ]);
  const convs = new Map(conversations.map((c) => [c.id, c]));

  return (
    <div className="chat-main chat-main-appels">
      <aside className="chat-list">
        <nav className="chat-onglets" aria-label="Sections de CeFoPExD Chat">
          <Link href="/messagerie">Discussions</Link>
          <Link href="/messagerie/appels" className="is-active" aria-current="page"><Phone size={14} /> Appels</Link>
        </nav>
        <ul className="chat-appels">
          {(appels ?? []).length === 0 && <li className="g-empty" style={{ padding: 16 }}>Aucun appel pour le moment. Lancez un appel audio ou vidéo depuis une discussion.</li>}
          {(appels ?? []).map((a) => {
            const c = convs.get(a.conversation_id);
            const sortant = a.lance_par === user.id;
            const manque = !sortant && (a.statut === "manque" || a.statut === "refuse" || (!a.repondu_le && a.statut === "termine"));
            const autre = c?.type === "direct" ? parId.get(c.membres[0] ?? "") : null;
            const duree = a.repondu_le && a.fin ? Math.max(1, Math.round((new Date(a.fin).getTime() - new Date(a.repondu_le).getTime()) / 60000)) : null;
            const Sens = manque ? PhoneMissed : sortant ? PhoneOutgoing : PhoneIncoming;
            return (
              <li key={a.id} className={manque ? "is-manque" : ""}>
                <Link href={`/messagerie/${a.conversation_id}`} className="chat-appel-qui">
                  {autre ? <Avatar p={autre} /> : <span className="chat-avatar chat-avatar-ico"><MessagesSquare size={18} /></span>}
                  <span>
                    <strong>{c?.titre ?? "Discussion"}</strong>
                    <small><Sens size={14} /> {manque ? "Manqué" : sortant ? "Sortant" : "Entrant"} · {new Date(a.debut).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Lome" })}{duree ? ` · ${duree} min` : ""}</small>
                  </span>
                </Link>
                <form action={rappeler}>
                  <input type="hidden" name="conversation" value={a.conversation_id} />
                  <input type="hidden" name="type" value={a.type} />
                  <button type="submit" className="chat-appel-btn" aria-label={a.type === "video" ? "Rappeler en vidéo" : "Rappeler"}>{a.type === "video" ? <Video size={19} /> : <Phone size={19} />}</button>
                </form>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className="chat-empty">
        <Phone size={42} />
        <h1>Appels CeFoPExD Chat</h1>
        <p>Retrouvez vos appels audio et vidéo. Touchez l&#39;icône à droite pour rappeler aussitôt, ou ouvrez la discussion.</p>
      </section>
    </div>
  );
}
