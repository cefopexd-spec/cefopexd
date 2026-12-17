import { LecteurCours } from "@/app/classe/cours/[id]/Outils";
import Link from "next/link";
import OuvrirInvites from "@/components/live/OuvrirInvites";
import { notFound } from "next/navigation";
import { CalendarClock, Mail, MapPin, Phone, Repeat, Download, FileText, KeyRound, Pencil, PlayCircle, Radio, Trash2, Users, Video } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import HeureLocale, { CompteARebours } from "@/components/HeureLocale";
import { getSession } from "@/lib/session";
import { ACCES_SESSION, STATUTS_SESSION, TYPES_SESSION } from "@/lib/roles";
import { lienFichierServeur } from "@/lib/lien-fichier";
import { tailleLisible } from "@/lib/fichiers";
import BarreClasse from "../BarreClasse";
import { instant } from "@/app/visio/CarteLive";
import { occurrence, texteDuree, texteRepetition } from "@/lib/recurrence";
import { activerCle, changerStatutSession, supprimerSupport } from "../actions";
import { DeposerSupport, PartagerLien } from "./Outils";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> };

export const metadata = { title: "Session" };

/* =============================================
   PAGE D'UNE SESSION : informations, lien à partager, supports, replays
   ============================================= */
export default async function SessionPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { ok } = await searchParams;
  const { supabase, user } = await getSession();
  const { data: s } = await supabase
    .from("sessions_live")
    .select("*, filieres(nom), matieres(nom)")
    .eq("id", id)
    .maybeSingle();
  if (!s) {
    if (!user) {
      return (
        <>
          <BarreClasse retour="/" />
          <main className="cv-main cv-narrow">
            <div className="g-card"><h1>Session privée</h1><p className="g-empty">Connectez-vous avec votre compte CeFoPExD pour accéder à cette session.</p>
              <Link href={`/connexion?next=/classe/${id}`} className="btn-hero-primary btn-sm">Se connecter</Link></div>
          </main>
        </>
      );
    }
    notFound();
  }
  const { data: acces } = await supabase.rpc("acces_session", { p_session: id });
  const animateur = acces === "animateur";
  const participant = animateur || acces === "participant";

  const [{ data: supports }, { data: replays }, { data: presences }] = await Promise.all([
    participant ? supabase.from("session_supports").select("*").eq("session_id", id).order("created_at") : Promise.resolve({ data: [] }),
    participant ? supabase.from("session_enregistrements").select("*").eq("session_id", id).order("debut", { ascending: false }) : Promise.resolve({ data: [] }),
    animateur ? supabase.from("session_presences").select("identite, nom, entree, sortie").eq("session_id", id).order("entree") : Promise.resolve({ data: [] }),
  ]);
  const { data: externes } = animateur
    ? await supabase.from("session_invites_externes").select("id, prenom, nom, email, telephone, created_at").eq("session_id", id).order("created_at", { ascending: false }).limit(500)
    : { data: [] };
  // Prochaine séance (liens répétés sur plusieurs jours)
  const t = instant();
  const seance = occurrence(s, t);
  const debutSeance = seance ? new Date(seance.debut).toISOString() : s.debut;
  const repetition = texteRepetition(s);

  // Durée de présence cumulée par participant
  const parPersonne = new Map<string, { nom: string; minutes: number; entree: string }>();
  for (const p of presences ?? []) {
    const fin = p.sortie ? new Date(p.sortie).getTime() : t;
    const m = Math.max(0, Math.round((fin - new Date(p.entree).getTime()) / 60000));
    const qui = String(p.identite).split(".")[0]; // même personne sur plusieurs appareils
    const x = parPersonne.get(qui);
    parPersonne.set(qui, { nom: p.nom ?? "Participant", minutes: (x?.minutes ?? 0) + m, entree: x?.entree ?? p.entree });
  }

  const statut = STATUTS_SESSION[s.statut];
  const fin = new Date(new Date(debutSeance).getTime() + s.duree_min * 60000).toISOString();
  const ouverte = s.statut === "en_direct" || animateur || (s.statut === "programmee" && !!seance && t >= seance.debut - 30 * 60000);

  return (
    <>
      <BarreClasse retour={user ? (s.type === "cours" ? "/classe" : "/visio") : "/"} titre={TYPES_SESSION[s.type]} />
      <main className="cv-main cv-narrow">
        {ok && <div className="form-ok" role="status">Session enregistrée. Les participants concernés ont été prévenus.</div>}
        <section className={`cv-session ${s.statut === "en_direct" ? "is-live" : ""}`}>
          <div className="cv-card-top">
            <span className={`g-status ${statut?.className}`}>{s.statut === "en_direct" ? "● En direct" : statut?.label}</span>
            <small>{TYPES_SESSION[s.type]}</small>
          </div>
          <h1>{s.titre}</h1>
          <p className="cv-session-when">
            <CalendarClock size={16} /> <HeureLocale iso={debutSeance} format="complet" avecLome /> → <HeureLocale iso={fin} format="heure" /> ({texteDuree(s.duree_min)})
          </p>
          {repetition && <p className="cv-session-meta"><Repeat size={15} /> Même lien {repetition}</p>}
          {s.theme && <p className="cv-session-meta"><strong>Thème :</strong> {s.theme}</p>}
          {s.lieu && <p className="cv-session-meta"><MapPin size={15} /> {s.lieu}</p>}
          <p className="cv-session-meta">
            <Users size={15} /> {s.animateur_nom ?? "Animateur"}
            {s.filieres?.nom && <> · {s.filieres.nom}{s.matieres?.nom ? ` — ${s.matieres.nom}` : ""}</>}
            {" "}· {ACCES_SESSION[s.acces]}
          </p>
          {s.description && <p className="g-message-text">{s.description}</p>}
          {s.statut === "programmee" && seance && <CompteARebours iso={debutSeance} />}

          <div className="cv-session-actions">
            {acces === "cle" ? (
              <ActionForm action={activerCle} submitLabel="Activer ma clé" className="g-form cv-key-form" submitClassName="btn-hero-primary btn-sm">
                <label className="field"><span><KeyRound size={14} /> Ce cours en ligne demande une clé d&#39;accès</span>
                  <input name="code" className="g-input cv-key" placeholder="CEF-XXXX-XXXX" required autoComplete="off" />
                </label>
              </ActionForm>
            ) : s.statut === "annulee" ? (
              <p className="form-error">Cette session a été annulée.</p>
            ) : s.statut === "terminee" && !animateur ? (
              <p className="g-empty">Session terminée{(replays ?? []).some((r) => r.statut === "termine") ? " : regardez le replay ci-dessous." : "."}</p>
            ) : !participant && !(s.acces === "public") ? (
              <p className="form-error">Vous n&#39;avez pas accès à cette session.</p>
            ) : ouverte ? (
              <Link href={`/classe/${id}/salle`} className="btn-hero-red cv-join">
                {s.statut === "en_direct" ? <Radio size={18} /> : <Video size={18} />} {animateur ? (s.statut === "en_direct" ? "Rejoindre en animateur" : "Démarrer la session") : "Rejoindre la session"}
              </Link>
            ) : (
              <p className="g-empty">{seance ? "La salle ouvrira 30 minutes avant le début." : "Toutes les séances sont passées."}</p>
            )}
            {s.code && (
              <p className="cv-code">
                <span>Code CeFoPExD Visio</span>
                <strong>{s.code}</strong>
                <small>À saisir dans « Rejoindre avec un code », sur le site ou dans l&#39;application.</small>
              </p>
            )}
            {animateur && s.acces !== "public" && <OuvrirInvites id={s.id} />}
            <PartagerLien chemin={s.code ? `/visio/rejoindre?code=${s.code}` : `/classe/${id}`} titre={s.titre} code={s.code ?? undefined} />
          </div>
        </section>

        {animateur && (externes ?? []).length > 0 && (
          <section className="g-card">
            <div className="g-card-head"><h2><Users size={18} /> Invités sans compte ({(externes ?? []).length})</h2></div>
            <ul className="cv-externes">
              {(externes ?? []).map((x) => (
                <li key={x.id}>
                  <strong>{x.prenom} {x.nom}</strong>
                  {x.email && <a href={`mailto:${x.email}`}><Mail size={13} /> {x.email}</a>}
                  {x.telephone && <a href={`tel:${x.telephone}`}><Phone size={13} /> {x.telephone}</a>}
                  <small><HeureLocale iso={x.created_at} format="complet" /></small>
                </li>
              ))}
            </ul>
          </section>
        )}

        {animateur && (
          <section className="g-card">
            <div className="g-card-head"><h2>Animation</h2></div>
            <div className="g-actions">
              <Link href={`/classe/programmer?id=${id}`} className="btn-hero-ghost btn-sm"><Pencil size={15} /> Modifier</Link>
              {s.statut !== "annulee" && s.statut !== "terminee" && (
                <ActionForm action={changerStatutSession} submitLabel="Annuler la session" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="statut" value="annulee" />
                </ActionForm>
              )}
              {(s.statut === "terminee" || s.statut === "annulee") && (
                <ActionForm action={changerStatutSession} submitLabel="Rouvrir la session" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm">
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="statut" value="programmee" />
                </ActionForm>
              )}
              <ActionForm action={changerStatutSession} submitLabel="Supprimer" className="g-inline-action" submitClassName="btn-hero-ghost btn-sm g-danger">
                <input type="hidden" name="id" value={id} /><input type="hidden" name="statut" value="supprimer" />
              </ActionForm>
            </div>
          </section>
        )}

        {participant && (
          <section className="g-card">
            <div className="g-card-head"><h2><FileText size={18} /> Supports de cours</h2></div>
            {(supports ?? []).length === 0 && <p className="g-empty">Aucun support pour le moment.</p>}
            <ul className="cv-files">
              {(supports ?? []).map((f) => (
                <li key={f.id}>
                  <FileText size={18} />
                  <a href={lienFichierServeur(f.cle, f.stockage, f.nom)} target="_blank" rel="noreferrer">{f.nom}</a>
                  <small>{tailleLisible(f.taille)}</small>
                  <a href={lienFichierServeur(f.cle, f.stockage, f.nom, true)} className="g-icon-btn" aria-label="Télécharger"><Download size={15} /></a>
                  {animateur && (
                    <ActionForm action={supprimerSupport} submitLabel="Retirer" className="g-inline-action" submitClassName="g-link-btn g-danger">
                      <input type="hidden" name="id" value={f.id} /><input type="hidden" name="session" value={id} />
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
            {animateur && <DeposerSupport session={id} />}
          </section>
        )}

        {participant && (replays ?? []).length > 0 && (
          <section className="g-card">
            <div className="g-card-head"><h2><PlayCircle size={18} /> Enregistrements (replay)</h2></div>
            {(replays ?? []).map((r) => (
              <div key={r.id} className="cv-replay">
                {r.statut === "termine" && r.cle_fichier ? (
                  <LecteurCours src={lienFichierServeur(r.cle_fichier, "r2", `${s.titre}.mp4`)} titre={s.titre} />
                ) : (
                  <p className="g-empty">{r.statut === "en_cours" ? "Enregistrement en cours…" : "Enregistrement indisponible."}</p>
                )}
                <small><HeureLocale iso={r.debut} />{r.duree_s ? ` · ${Math.round(r.duree_s / 60)} min` : ""}{r.taille ? ` · ${tailleLisible(r.taille)}` : ""}</small>
              </div>
            ))}
          </section>
        )}

        {animateur && parPersonne.size > 0 && (
          <section className="g-card">
            <div className="g-card-head"><h2><Users size={18} /> Présence en ligne ({parPersonne.size})</h2></div>
            <div className="g-table-wrap">
              <table className="g-table g-table-compact">
                <thead><tr><th>Participant</th><th>Première connexion</th><th>Temps de présence</th></tr></thead>
                <tbody>
                  {[...parPersonne.values()].map((p, i) => (
                    <tr key={i}><td>{p.nom}</td><td><HeureLocale iso={p.entree} format="heure" /></td><td>{p.minutes} min</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {animateur && <p className="field-hint"><Trash2 size={12} /> Les participants exclus pendant la session ne peuvent plus revenir, sauf si vous rouvrez la session.</p>}
      </main>
    </>
  );
}
