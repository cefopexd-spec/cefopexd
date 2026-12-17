import { NextResponse, type NextRequest } from "next/server";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { urlsPhotos } from "@/lib/fichiers";
import { MESSAGE_LIVEKIT_MANQUANT, creerJeton, identiteAppareil, livekitConfig } from "@/lib/livekit";
import { occurrence } from "@/lib/recurrence";

export const dynamic = "force-dynamic";

const erreur = (message: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ erreur: message, ...extra }, { status });

/* =============================================
   JETON D'ACCÈS À UNE SALLE LIVEKIT
   - { session } : cours, réunion, événement, direct (droits vérifiés par la base)
   - { appel }   : appel audio / vidéo d'une discussion
   - { nom }     : nom affiché d'un invité sans compte (sessions publiques)
   ============================================= */
export async function POST(req: NextRequest) {
  if (!livekitConfig()) return erreur(MESSAGE_LIVEKIT_MANQUANT, 503);
  const corps = (await req.json().catch(() => ({}))) as {
    session?: string; appel?: string; nom?: string; appareil?: string;
    prenom?: string; nomFamille?: string; email?: string; telephone?: string; motDePasse?: string;
  };
  const { supabase, user, profil } = await getSession();
  const membre = !!user && !!profil && !!roleActif(profil);

  let photo: string | null = null;
  if (membre && profil) {
    const photos = await urlsPhotos(supabase, [profil.photo_path]);
    photo = (profil.photo_path && photos.get(profil.photo_path)) || profil.photo_url;
  }
  const monNom = membre ? nomComplet(profil) || profil!.pseudo : "";

  /* ---------- Appel d'une discussion ---------- */
  if (corps.appel) {
    if (!membre) return erreur("Connectez-vous pour rejoindre l'appel.", 401);
    const { data: appel } = await supabase.from("appels").select("id, salle, type, statut").eq("id", corps.appel).maybeSingle();
    if (!appel) return erreur("Appel introuvable.", 404);
    if (["termine", "manque", "refuse"].includes(appel.statut)) return erreur("Cet appel est terminé.", 410);
    const { jeton, url } = await creerJeton({
      salle: appel.salle, identite: identiteAppareil(user!.id, corps.appareil), nom: monNom, role: "participant",
      peutParler: true, peutPartagerEcran: true, chat: true, enAttente: false, photo, dureeH: 4,
    });
    return NextResponse.json({ jeton, url, type: appel.type });
  }

  /* ---------- Session de la classe virtuelle ---------- */
  if (!corps.session) return erreur("Session non précisée.", 400);
  const { data: s } = await supabase.from("sessions_live").select("*").eq("id", corps.session).maybeSingle();
  if (!s) return erreur(user ? "Session introuvable ou non accessible avec votre compte." : "Connectez-vous pour rejoindre cette session.", user ? 404 : 401);
  const { data: acces } = await supabase.rpc("acces_session", { p_session: s.id });
  if (acces === "cle") return erreur("Ce cours en ligne demande une clé d'accès. Saisissez votre clé sur la page du cours.", 403, { cle: true });
  if (!acces) return erreur("Vous n'avez pas accès à cette session.", 403);
  const animateur = acces === "animateur";
  if (s.statut === "annulee") return erreur("Cette session a été annulée.", 410);
  if (s.statut === "terminee" && !animateur) return erreur("Cette session est terminée.", 410);
  // Prochaine séance (répétition sur plusieurs jours) : la salle ouvre 30 minutes avant
  const seance = occurrence(s);
  if (!animateur && s.statut !== "en_direct") {
    if (!seance) return erreur("Toutes les séances de cette réunion sont passées.", 410);
    if (Date.now() < seance.debut - 30 * 60 * 1000) {
      const quand = new Date(seance.debut).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lome" });
      return erreur(`La salle ouvre 30 minutes avant le début : ${quand} (heure de Lomé).`, 425);
    }
  }
  // Mot de passe de la réunion
  if (!animateur && s.protege) {
    const { data: ok } = await supabase.rpc("verifier_mot_de_passe_session", { p_session: s.id, p_mot: String(corps.motDePasse ?? "") });
    if (!ok) return erreur(corps.motDePasse ? "Mot de passe incorrect." : "Cette réunion est protégée : saisissez le mot de passe.", 403, { motDePasse: true });
  }

  let identite: string;
  let nom: string;
  if (membre) {
    identite = identiteAppareil(user!.id, corps.appareil);
    nom = monNom;
  } else {
    // Invité sans compte : formulaire prénom, nom, e-mail ou téléphone
    const propre = (v?: string) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
    const prenom = propre(corps.prenom);
    const famille = propre(corps.nomFamille);
    if (!prenom || !famille) return erreur("Indiquez votre prénom et votre nom pour rejoindre la réunion.", 400, { nom: true });
    const { data: id, error: e } = await supabase.rpc("enregistrer_invite_externe", {
      p_session: s.id, p_prenom: prenom, p_nom: famille, p_email: String(corps.email ?? ""), p_telephone: String(corps.telephone ?? ""),
    });
    if (e || !id) return erreur(e?.message ?? "Entrée impossible.", 400, { nom: true });
    identite = String(id);
    nom = `${prenom} ${famille}`;
  }
  if ((s.exclus as string[]).includes(identite.split(".")[0])) return erreur("L'animateur vous a retiré(e) de cette session.", 403);

  const role = animateur ? "animateur" : membre ? "participant" : "invite";
  const { jeton, url } = await creerJeton({
    salle: s.salle,
    identite,
    nom,
    role,
    peutParler: animateur || s.participants_parlent,
    peutPartagerEcran: animateur || s.partage_ecran === "tous",
    chat: s.chat_actif,
    enAttente: !animateur && s.salle_attente,
    photo,
    dureeH: Math.min(30, Math.ceil(s.duree_min / 60) + 3),
  });

  if (animateur && s.statut !== "en_direct") {
    await supabase.from("sessions_live").update({ statut: "en_direct", debut_reel: s.debut_reel ?? new Date().toISOString() }).eq("id", s.id);
  }

  return NextResponse.json({
    jeton, url, role, identite,
    options: {
      micro: !s.micro_coupe_entree, camera: !s.camera_coupee_entree, chat: s.chat_actif,
      attente: !animateur && s.salle_attente, parole: animateur || s.participants_parlent, ecranTous: s.partage_ecran === "tous",
    },
  });
}
