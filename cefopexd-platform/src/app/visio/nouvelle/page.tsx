import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarPlus, Hash, Plus } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";
import { nouvelleReunion } from "../actions";

export const metadata = { title: "Nouvelle réunion" };

/* =============================================
   CEFOPEXD LIVE — NOUVELLE RÉUNION INSTANTANÉE
   ============================================= */
export default async function NouvelleReunionPage() {
  const { user, profil } = await getSession();
  if (!user) redirect("/connexion?next=/visio/nouvelle");
  const role = roleActif(profil);
  const personnel = !!role && ROLES_PERSONNEL.includes(role);

  if (!personnel) {
    return (
      <div className="lv-page lv-etroit">
        <section className="lv-panneau">
          <h1><Hash size={22} /> Rejoindre une réunion</h1>
          <p>Les réunions sont ouvertes par le personnel du centre. Demandez le code à l&#39;organisateur, puis saisissez-le pour entrer.</p>
          <Link href="/visio/rejoindre" className="lv-btn-principal">Saisir un code</Link>
        </section>
      </div>
    );
  }

  return (
    <div className="lv-page lv-etroit">
      <section className="lv-panneau">
        <h1><Plus size={22} /> Nouvelle réunion</h1>
        <p>La salle s&#39;ouvre immédiatement. Vous recevez un code et un lien à partager.</p>
        <ActionForm action={nouvelleReunion} submitLabel="Ouvrir la salle maintenant" className="lv-form" submitClassName="lv-btn-principal">
          <label className="lv-field"><span>Titre</span><input name="titre" placeholder={`Réunion de ${nomComplet(profil) || "CeFoPExD"}`} maxLength={160} /></label>
          <div className="lv-form-ligne">
            <label className="lv-field"><span>Type</span>
              <select name="type" defaultValue="reunion">
                <option value="reunion">Réunion</option>
                <option value="cours">Cours en ligne</option>
                <option value="evenement">Conférence / colloque</option>
                <option value="direct">Direct</option>
              </select>
            </label>
            <label className="lv-field"><span>Durée prévue</span>
              <select name="duree_min" defaultValue="60">
                <option value="30">30 min</option><option value="60">1 h</option><option value="90">1 h 30</option>
                <option value="120">2 h</option><option value="180">3 h</option><option value="240">4 h</option>
              </select>
            </label>
          </div>
          <fieldset className="lv-choix">
            <legend>Qui peut entrer ?</legend>
            <label><input type="radio" name="acces" value="membres" defaultChecked /><span><strong>Membres du CeFoPExD</strong><small>Toute personne inscrite et validée sur la plateforme</small></span></label>
            <label><input type="radio" name="acces" value="personnel" /><span><strong>Personnel uniquement</strong><small>Direction, administration, professeurs</small></span></label>
            <label><input type="radio" name="acces" value="public" /><span><strong>Toute personne ayant le lien</strong><small>Invités extérieurs, avec salle d&#39;attente</small></span></label>
          </fieldset>
          <div className="lv-options">
            <label className="g-check"><input type="checkbox" name="salle_attente" defaultChecked /> Salle d&#39;attente : j&#39;accepte chaque participant avant son entrée</label>
            <label className="g-check"><input type="checkbox" name="micro_coupe" defaultChecked /> Micros coupés à l&#39;entrée</label>
            <label className="g-check"><input type="checkbox" name="mode_conference" /> Mode conférence (je donne la parole)</label>
            <label className="g-check"><input type="checkbox" name="ecran_tous" /> Tout le monde peut partager son écran</label>
          </div>
        </ActionForm>
        <Link href="/classe/programmer?type=reunion" className="lv-lien-suite"><CalendarPlus size={15} /> Programmer pour plus tard, avec invitations →</Link>
      </section>
    </div>
  );
}
