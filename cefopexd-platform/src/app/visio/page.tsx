import Link from "next/link";
import { CalendarDays, CalendarPlus, Download, Hash, Headphones, LogIn, MonitorUp, Plus, Radio, ShieldCheck, Users, Video } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { LogoCefoLive } from "@/components/marques/Logos";
import { getSession, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";
import { livekitConfig } from "@/lib/livekit";
import CarteLive, { SELECT_LIVE, ilYaHeures, instant, type SessionLive } from "./CarteLive";
import { rejoindreParCode } from "./actions";

export const metadata = { title: "Accueil" };

/* =============================================
   CEFOPEXD LIVE — ACCUEIL
   ============================================= */
export default async function VisioAccueil() {
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  const personnel = !!role && ROLES_PERSONNEL.includes(role);
  const actif = !!livekitConfig();

  const { data } = user
    ? await supabase.from("sessions_live").select(SELECT_LIVE).in("statut", ["programmee", "en_direct"])
      .gte("debut", ilYaHeures(12)).order("debut").limit(60)
    : await supabase.from("sessions_live").select(SELECT_LIVE).eq("acces", "public").in("statut", ["programmee", "en_direct"])
      .gte("debut", ilYaHeures(12)).order("debut").limit(12);
  const maintenant = instant();
  const sessions = ((data ?? []) as unknown as SessionLive[]).filter((s) => s.statut === "en_direct" || new Date(s.debut).getTime() + s.duree_min * 60000 > maintenant);
  const direct = sessions.filter((s) => s.statut === "en_direct");
  const prochaines = sessions.filter((s) => s.statut !== "en_direct").slice(0, 6);

  return (
    <div className="lv-page">
      {!actif && <p className="lv-alerte" role="status">CeFoPExD Live ouvre très bientôt : la vidéo est en cours d&#39;activation sur le serveur.</p>}

      <section className="lv-hero">
        <div className="lv-hero-texte">
          <span className="lv-kicker"><Radio size={14} /> CeFoPExD Live</span>
          <h1>{profil?.prenom ? `Bonjour ${profil.prenom},` : "La visioconférence"} <em>{profil?.prenom ? "prêt(e) pour le direct ?" : "du CeFoPExD"}</em></h1>
          <p>Réunions, cours en ligne, conférences, colloques et grands événements en direct : vidéo HD, partage d&#39;écran, discussion, mains levées et enregistrement, sur le site et dans l&#39;application.</p>
        </div>
        <ActionForm action={rejoindreParCode} submitLabel="Rejoindre" className="lv-rejoindre" submitClassName="lv-btn-principal">
          <label htmlFor="code-accueil">Vous avez un code ?</label>
          <div className="lv-champ-code">
            <Hash size={18} />
            <input id="code-accueil" name="code" placeholder="kmb-rtx-quz" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
          </div>
        </ActionForm>
      </section>

      <nav className="lv-actions" aria-label="Actions rapides">
        {personnel && (
          <Link href="/visio/nouvelle" className="lv-action is-rouge"><span><Plus size={24} /></span><strong>Nouvelle réunion</strong><small>Démarrer tout de suite</small></Link>
        )}
        <Link href="/visio/rejoindre" className="lv-action is-bleu"><span><Hash size={24} /></span><strong>Rejoindre</strong><small>Avec un code ou un lien</small></Link>
        {personnel && (
          <Link href="/classe/programmer?type=reunion" className="lv-action is-orange"><span><CalendarPlus size={24} /></span><strong>Programmer</strong><small>Réunion, cours, conférence</small></Link>
        )}
        <Link href="/visio/agenda" className="lv-action is-vert"><span><CalendarDays size={24} /></span><strong>Agenda</strong><small>Toutes les sessions</small></Link>
        <Link href="/visio/materiel" className="lv-action is-nuit"><span><Headphones size={24} /></span><strong>Tester</strong><small>Caméra, micro, haut-parleur</small></Link>
      </nav>

      {direct.length > 0 && (
        <section>
          <h2 className="lv-titre"><span className="lv-pastille" /> En direct maintenant</h2>
          <div className="lv-grille">{direct.map((s) => <CarteLive key={s.id} s={s} />)}</div>
        </section>
      )}

      <section>
        <h2 className="lv-titre"><Video size={18} /> Prochaines sessions</h2>
        {prochaines.length === 0 ? (
          <p className="lv-vide">{user ? "Aucune session programmée pour vous pour le moment." : "Connectez-vous pour voir les réunions et cours qui vous concernent."}</p>
        ) : (
          <div className="lv-grille">{prochaines.map((s) => <CarteLive key={s.id} s={s} />)}</div>
        )}
        {sessions.length > 6 && <Link href="/visio/agenda" className="lv-lien-suite">Voir tout l&#39;agenda →</Link>}
      </section>

      {!user && (
        <section className="lv-invite">
          <LogoCefoLive taille={56} />
          <div>
            <h2>Votre espace CeFoPExD Live</h2>
            <p>Connectez-vous avec votre compte CeFoPExD pour voir vos réunions, vos cours en direct et les replays.</p>
          </div>
          <Link href="/connexion?next=/visio" className="lv-btn-principal"><LogIn size={17} /> Se connecter</Link>
        </section>
      )}

      <section className="lv-atouts" aria-label="Fonctions de CeFoPExD Live">
        <div><Video size={20} /><strong>Vidéo HD</strong><small>Jusqu&#39;à des centaines de participants</small></div>
        <div><MonitorUp size={20} /><strong>Partage d&#39;écran</strong><small>Présentations, logiciels, vidéos</small></div>
        <div><Users size={20} /><strong>Animation</strong><small>Mains levées, parole, salle d&#39;attente</small></div>
        <div><ShieldCheck size={20} /><strong>Sécurisé</strong><small>Accès réservé, codes, exclusions</small></div>
        <Link href="/logiciels#cefopexd-live" className="lv-atout-app"><Download size={20} /><strong>L&#39;application</strong><small>Windows, Android, Linux, Chromebook</small></Link>
      </section>
    </div>
  );
}
