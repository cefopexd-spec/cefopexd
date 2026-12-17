import Link from "next/link";
import OuvrirInvites from "@/components/live/OuvrirInvites";
import { lienCarte } from "@/lib/carte";
import { notFound } from "next/navigation";
import { CheckCircle2, Send, Video } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import { diffuserInvitation } from "../../actions";
import { getSession, nomComplet } from "@/lib/session";
import { PartagerLien } from "@/app/classe/[id]/Outils";
import { ACCES_SESSION, PUBLICS_LIVE } from "@/lib/roles";
import HeureLocale from "@/components/HeureLocale";
import { texteDuree, texteRepetition } from "@/lib/recurrence";

export const metadata = { title: "Réunion prête" };
type Props = { params: Promise<{ id: string }> };

/* =============================================
   CEFOPEXD LIVE — LA RÉUNION EST PRÊTE : code, lien, démarrage
   ============================================= */
export default async function ReunionPrete({ params }: Props) {
  const { id } = await params;
  const { supabase, user } = await getSession();
  const { data: s } = await supabase.from("sessions_live").select("id, titre, code, acces, publics, debut, duree_min, theme, lieu, jours_semaine, repetition_fin, protege, animateur_id").eq("id", id).maybeSingle();
  if (!s) notFound();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://www.cefopexd.com";
  const lienComplet = `${site}/visio/rejoindre?code=${s.code}`;
  // Discussions de l'organisateur (CeFoPExD Chat) où envoyer l'invitation
  type Conv = { id: string; titre: string | null; type: string; conversation_membres: { profil_id: string; profils: { prenom: string | null; nom: string | null; pseudo: string } | null }[] };
  const { data: convs } = user
    ? await supabase.from("conversations").select("id, titre, type, conversation_membres(profil_id, profils(prenom, nom, pseudo))").order("dernier_message_at", { ascending: false }).limit(40)
    : { data: [] };
  const discussions = ((convs ?? []) as unknown as Conv[]).map((c) => ({
    id: c.id,
    nom: c.titre || c.conversation_membres.filter((m) => m.profil_id !== user?.id).map((m) => nomComplet(m.profils) || m.profils?.pseudo).filter(Boolean).join(", ") || "Discussion",
    groupe: c.type === "groupe",
  }));
  return (
    <div className="lv-page lv-etroit">
      <section className="lv-panneau lv-prete">
        <CheckCircle2 size={44} className="lv-prete-ico" />
        <h1>Votre lien est prêt</h1>
        <p className="lv-prete-titre">{s.titre}</p>
        <ul className="lv-prete-infos">
          <li><strong>Quand :</strong> <HeureLocale iso={s.debut} format="complet" avecLome /> · {texteDuree(s.duree_min)}</li>
          {texteRepetition(s) && <li><strong>Répétition :</strong> {texteRepetition(s)}</li>}
          {s.theme && <li><strong>Thème :</strong> {s.theme}</li>}
          {s.lieu && <li><strong>Lieu :</strong> {s.lieu}{lienCarte(s.lieu) && <> · <a href={lienCarte(s.lieu)!} target="_blank" rel="noreferrer">Voir sur la carte</a></>}</li>}
          {(s.publics ?? []).length > 0 && <li><strong>Prévenus dans leur espace :</strong> {PUBLICS_LIVE.filter((x) => s.publics.includes(x.value)).map((x) => x.label).join(", ")}</li>}
          {s.protege && <li><strong>Protégée :</strong> communiquez le mot de passe aux participants.</li>}
        </ul>
        <div className="lv-code-grand"><span>Code de la réunion</span><strong>{s.code}</strong></div>
        <div className="lv-lien-complet"><span>Lien d&#39;invitation (participation)</span><code>{lienComplet}</code></div>
        {s.acces !== "public" && user && (s.animateur_id === user.id) && <OuvrirInvites id={s.id} />}
        <p className="lv-vide">{ACCES_SESSION[s.acces]}. Partagez le code ou le lien : on rejoint depuis le site ou depuis l&#39;application CeFoPExD Visio.</p>
        <PartagerLien chemin={`/visio/rejoindre?code=${s.code}`} titre={s.titre} code={s.code}
          infos={[`Le ${new Date(s.debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" })} (heure de Lomé) · ${texteDuree(s.duree_min)}`, texteRepetition(s) ? `Répétition : ${texteRepetition(s)}` : "", s.theme ? `Thème : ${s.theme}` : "", s.lieu ? `Lieu : ${s.lieu}` : ""].filter(Boolean).join("\n")} />
        {user && (
          <details className="lv-diffuser" open>
            <summary><Send size={16} /> Envoyer l&#39;invitation dans les espaces du site, par e-mail ou dans le chat</summary>
            <ActionForm action={diffuserInvitation} submitLabel="Envoyer l'invitation" className="lv-form" submitClassName="lv-btn-principal">
              <input type="hidden" name="id" value={s.id} />
              <fieldset className="lv-publics">
                <legend>Prévenir dans leur espace (notification avec le lien)</legend>
                <div className="lv-publics-grille">
                {PUBLICS_LIVE.map((p) => (
                  <label key={p.value} className="lv-public">
                    <input type="checkbox" name="publics" value={p.value} defaultChecked={(s.publics ?? []).includes(p.value)} />
                    <span><strong>{p.label}</strong><small>{p.detail}</small></span>
                  </label>
                ))}
                </div>
                <label className="g-check"><input type="checkbox" name="email_publics" /> Leur envoyer aussi le lien par e-mail</label>
              </fieldset>
              {discussions.length > 0 && (
                <fieldset className="lv-publics">
                  <legend>Envoyer dans CeFoPExD Chat</legend>
                  <div className="lv-discussions">
                    {discussions.map((d) => (
                      <label key={d.id} className="lv-public"><input type="checkbox" name="conversations" value={d.id} /> <span><strong>{d.nom}</strong><small>{d.groupe ? "Groupe" : "Discussion"}</small></span></label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label className="field"><span>Adresses e-mail (personnes extérieures)</span>
                <textarea name="emails" rows={2} placeholder="une ou plusieurs adresses, séparées par des virgules" />
              </label>
            </ActionForm>
          </details>
        )}
        <Link href={`/classe/${s.id}/salle`} className="lv-btn-principal lv-btn-grand"><Video size={20} /> Ouvrir la salle maintenant</Link>
        <Link href={`/classe/${s.id}`} className="lv-lien-suite">Ajouter des supports ou des invités →</Link>
      </section>
    </div>
  );
}
