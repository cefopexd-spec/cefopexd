import { NextResponse, type NextRequest } from "next/server";
import { TrackSource } from "livekit-server-sdk";
import { getSession } from "@/lib/session";
import { MESSAGE_LIVEKIT_MANQUANT, SOURCES, compteDe, salleService } from "@/lib/livekit";
import { estRepetee, occurrence } from "@/lib/recurrence";

export const dynamic = "force-dynamic";

type Action =
  | "couper_micro" | "couper_camera" | "arreter_ecran" | "couper_tous" | "exclure"
  | "donner_parole" | "retirer_parole" | "autoriser_ecran" | "admettre" | "admettre_tous" | "refuser"
  | "baisser_main" | "baisser_toutes" | "promouvoir" | "terminer"
  | "projecteur" | "retirer_ecran" | "refuser_demande" | "mettre_attente" | "retirer_coanimateur" | "renommer"
  | "mode" | "chat" | "attente" | "ecran_tous" | "couper_cameras"
  | "autoriser_enregistrement" | "retirer_enregistrement" | "affichage" | "reglage_camera" | "demander_media";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* =============================================
   MODÉRATION D'UNE SALLE (animateurs uniquement)
   Micros, caméras, parole, salle d'attente, exclusion, fin de session
   ============================================= */
export async function POST(req: NextRequest) {
  const salles = salleService();
  if (!salles) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session, action, identite, valeur, nom } = (await req.json().catch(() => ({}))) as {
    session?: string; action?: Action; identite?: string; valeur?: string; nom?: string;
  };
  const { supabase, user } = await getSession();
  if (!user || !session || !action) return NextResponse.json({ erreur: "Requête invalide." }, { status: 400 });

  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Action réservée aux animateurs." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("id, salle, exclus, partage_ecran, chat_actif, participants_parlent, salle_attente, debut, duree_min, jours_semaine, repetition_fin").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });

  let ecranTous = s.partage_ecran === "tous";
  let chatActif = s.chat_actif;
  const permission = (parle: boolean, ecran = false) => ({
    canSubscribe: true,
    canPublish: parle,
    canPublishData: chatActif || parle,
    canPublishSources: ecran || ecranTous ? SOURCES.tout : SOURCES.parole,
    canUpdateMetadata: true,
  });
  // Participants « ordinaires » (ni animateurs, ni caméras, ni en salle d'attente)
  const ordinaire = (p: { identity: string; attributes: Record<string, string> }) =>
    compteDe(p.identity) !== user.id && !["animateur", "camera"].includes(p.attributes.role) && p.attributes.attente !== "1";

  // État partagé de la salle (lu par tous les participants)
  const majMeta = async (patch: Record<string, unknown>) => {
    const [salle] = await salles.listRooms([s.salle]);
    let meta: Record<string, unknown> = {};
    try { meta = JSON.parse(salle?.metadata || "{}"); } catch { /* vide */ }
    await salles.updateRoomMetadata(s.salle, JSON.stringify({ ...meta, ...patch }));
  };
  const oui = valeur === "1" || valeur === "on" || valeur === "reunion";

  try {
    const participants = await salles.listParticipants(s.salle);
    const cible = identite ? participants.find((p) => p.identity === identite) : undefined;
    const exigeCible = !["affichage", "couper_tous", "admettre_tous", "baisser_toutes", "terminer", "projecteur", "mode", "chat", "attente", "ecran_tous", "couper_cameras"].includes(action)
      || (action === "projecteur" && !!identite);
    if (exigeCible && !cible) return NextResponse.json({ erreur: "Participant introuvable dans la salle." }, { status: 404 });

    const couper = async (p: (typeof participants)[number], source: TrackSource) => {
      for (const t of p.tracks.filter((t) => t.source === source && !t.muted)) {
        await salles.mutePublishedTrack(s.salle, p.identity, t.sid, true);
      }
    };

    switch (action) {
      case "couper_micro": await couper(cible!, TrackSource.MICROPHONE); break;
      case "couper_camera": await couper(cible!, TrackSource.CAMERA); break;
      case "arreter_ecran":
        await couper(cible!, TrackSource.SCREEN_SHARE);
        await couper(cible!, TrackSource.SCREEN_SHARE_AUDIO);
        break;
      case "couper_tous":
        for (const p of participants.filter(ordinaire)) {
          await couper(p, TrackSource.MICROPHONE);
        }
        break;
      case "exclure":
      case "refuser":
        // Le compte est retiré de tous ses appareils
        // (et sa caméra personnelle, son téléphone) ; « refuser » une caméra ne retire qu’elle
        if (action === "refuser" && cible!.identity.startsWith("camera-")) { await salles.removeParticipant(s.salle, cible!.identity); break; }
        for (const p of participants.filter((x) => compteDe(x.identity.replace(/^camera-/, "")) === compteDe(cible!.identity))) await salles.removeParticipant(s.salle, p.identity);
        if (action === "exclure") {
          await supabase.from("sessions_live").update({ exclus: [...new Set([...(s.exclus as string[]), compteDe(cible!.identity)])] }).eq("id", s.id);
        }
        break;
      case "demander_media": {
        // Demande d'activer la caméra ou le micro : passe par les attributs (toujours reçue),
        // et donne la parole si besoin pour que le participant puisse accepter
        const quoi = valeur === "camera" ? "camera" : "micro";
        const parle = cible!.attributes.parole === "1" || cible!.attributes.role === "animateur";
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { appel: `${quoi}:${Date.now()}`, ...(parle ? {} : { parole: "1", main: "" }) },
          ...(parle ? {} : { permission: permission(true) }),
        });
        break;
      }
      case "donner_parole":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "1", main: "" }, permission: permission(true) });
        break;
      case "retirer_parole":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "0" }, permission: permission(false) });
        break;
      case "autoriser_ecran":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "1", main: "", demande: "", ecran: "1" }, permission: permission(true, true) });
        break;
      case "admettre":
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { attente: "0" }, permission: permission(s.participants_parlent || cible!.attributes.parole === "1"),
        });
        break;
      case "admettre_tous":
        for (const p of participants.filter((p) => p.attributes.attente === "1")) {
          await salles.updateParticipant(s.salle, p.identity, { attributes: { attente: "0" }, permission: permission(s.participants_parlent) });
        }
        break;
      case "baisser_main":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { main: "" } });
        break;
      case "baisser_toutes":
        for (const p of participants.filter((p) => p.attributes.main)) {
          await salles.updateParticipant(s.salle, p.identity, { attributes: { main: "" } });
        }
        break;
      case "promouvoir":
        if (!UUID.test(compteDe(cible!.identity))) return NextResponse.json({ erreur: "Un invité sans compte ne peut pas co-animer." }, { status: 400 });
        await supabase.from("session_participants").upsert({ session_id: s.id, profil_id: compteDe(cible!.identity), role: "coanimateur" });
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { role: "animateur", parole: "1", main: "", attente: "0" }, permission: permission(true, true),
        });
        break;
      case "couper_cameras":
        for (const p of participants.filter(ordinaire)) await couper(p, TrackSource.CAMERA);
        break;
      case "projecteur":
        await majMeta({ projecteur: cible?.identity ?? null });
        break;
      case "retirer_ecran":
        await couper(cible!, TrackSource.SCREEN_SHARE);
        await couper(cible!, TrackSource.SCREEN_SHARE_AUDIO);
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { ecran: "0", demande: "" },
          permission: { ...permission(cible!.attributes.parole === "1"), canPublishSources: SOURCES.parole },
        });
        break;
      // L'organisateur décide qui peut enregistrer la réunion (liste gardée dans l'état de la salle, non modifiable par les participants)
      case "autoriser_enregistrement":
      case "retirer_enregistrement": {
        const [salle] = await salles.listRooms([s.salle]);
        let meta: { enregistreurs?: string[] } = {};
        try { meta = JSON.parse(salle?.metadata || "{}"); } catch { /* vide */ }
        const liste = new Set(meta.enregistreurs ?? []);
        if (action === "autoriser_enregistrement") liste.add(cible!.identity); else liste.delete(cible!.identity);
        await majMeta({ enregistreurs: [...liste].slice(0, 50) });
        if (cible!.attributes.demande === "enregistrer") await salles.updateParticipant(s.salle, cible!.identity, { attributes: { demande: "" } });
        break;
      }
      // L'organisateur impose la disposition à tous (galerie, intervenant en grand, position et taille des vignettes) ; vide = chacun choisit
      case "affichage": {
        let a: { disposition?: string; bande?: string; taille?: string } | null = null;
        try { a = valeur ? JSON.parse(valeur) : null; } catch { a = null; }
        const propre = a && {
          disposition: a.disposition === "intervenant" ? "intervenant" : "galerie",
          bande: ["bas", "haut", "gauche", "droite"].includes(a.bande ?? "") ? a.bande : "bas",
          taille: ["petite", "moyenne", "grande"].includes(a.taille ?? "") ? a.taille : "moyenne",
        };
        await majMeta({ affichage: propre });
        break;
      }
      // Pilotage à distance d'une caméra téléphone : son, volume, rotation, objectif, zoom, lampe, pause, qualité
      case "reglage_camera": {
        if (!/^camera-[1-8]$/.test(cible!.identity)) return NextResponse.json({ erreur: "Ce participant n'est pas une caméra." }, { status: 400 });
        let r: Record<string, unknown> = {};
        try { r = JSON.parse(valeur || "{}"); } catch { r = {}; }
        const PERMIS: Record<string, RegExp> = {
          son: /^[01]$/, gain: /^\d{1,3}$/, rotation: /^(0|90|180|270)$/, face: /^(user|environment)$/, zoom: /^\d{1,2}(\.\d)?$/,
          lampe: /^[01]$/, pause: /^[01]$/, miroir: /^[01]$/, bruit: /^[01]$/, qualite: /^(540p|720p|1080p)$/, ips: /^(30|60)$/,
        };
        const attributs: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) if (PERMIS[k]?.test(String(v))) attributs[k] = String(v);
        if (!Object.keys(attributs).length) return NextResponse.json({ erreur: "Réglage invalide." }, { status: 400 });
        // Un seul attribut, horodaté : le même ordre envoyé deux fois est bien appliqué deux fois
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { r_ordre: JSON.stringify({ ...attributs, t: Date.now() }) } });
        break;
      }
      case "refuser_demande":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { demande: "" } });
        break;
      case "mettre_attente":
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { attente: "1", main: "", demande: "" },
          permission: { canSubscribe: false, canPublish: false, canPublishData: false, canUpdateMetadata: true },
        });
        break;
      case "retirer_coanimateur":
        if (cible!.identity === user.id) return NextResponse.json({ erreur: "Vous ne pouvez pas vous retirer vous-même." }, { status: 400 });
        await supabase.from("session_participants").delete().eq("session_id", s.id).eq("profil_id", cible!.identity).eq("role", "coanimateur");
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { role: "participant", parole: s.participants_parlent ? "1" : "0" }, permission: permission(s.participants_parlent),
        });
        break;
      case "renommer": {
        const propre = String(nom ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
        if (propre.length < 2) return NextResponse.json({ erreur: "Nom trop court." }, { status: 400 });
        await salles.updateParticipant(s.salle, cible!.identity, { name: propre });
        break;
      }
      case "mode": {
        // reunion : tout le monde parle · conference : seuls les animateurs et ceux qui ont la parole
        await supabase.from("sessions_live").update({ participants_parlent: oui }).eq("id", s.id);
        for (const p of participants.filter(ordinaire)) {
          await salles.updateParticipant(s.salle, p.identity, { attributes: { parole: oui ? "1" : "0" }, permission: permission(oui) });
        }
        await majMeta({ mode: oui ? "reunion" : "conference" });
        break;
      }
      case "chat":
        chatActif = oui;
        await supabase.from("sessions_live").update({ chat_actif: oui }).eq("id", s.id);
        for (const p of participants.filter(ordinaire)) {
          await salles.updateParticipant(s.salle, p.identity, { permission: permission(p.attributes.parole === "1") });
        }
        await majMeta({ chat: oui });
        break;
      case "attente":
        await supabase.from("sessions_live").update({ salle_attente: oui }).eq("id", s.id);
        await majMeta({ attente: oui });
        break;
      case "ecran_tous":
        ecranTous = oui;
        await supabase.from("sessions_live").update({ partage_ecran: oui ? "tous" : "animateurs" }).eq("id", s.id);
        for (const p of participants.filter(ordinaire)) {
          await salles.updateParticipant(s.salle, p.identity, { permission: permission(p.attributes.parole === "1") });
        }
        await majMeta({ ecranTous: oui });
        break;
      case "terminer": {
        // « definitif » : la réunion est close pour de bon (les séances suivantes sont annulées)
        const definitif = valeur === "definitif";
        const suite = !definitif && estRepetee(s) && !!occurrence(s, Date.now() + 60 * 1000);
        const aujourdhui = new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Lome" });
        await supabase.from("sessions_live").update({
          statut: suite ? "programmee" : "terminee", fin_reel: new Date().toISOString(),
          ...(suite ? { debut_reel: null } : {}), ...(definitif && estRepetee(s) ? { repetition_fin: aujourdhui } : {}),
        }).eq("id", s.id);
        await salles.deleteRoom(s.salle).catch(() => {});
        break;
      }
      default:
        return NextResponse.json({ erreur: "Action inconnue." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Action impossible.";
    return NextResponse.json({ erreur: /not found|does not exist/i.test(message) ? "La salle n'est pas ouverte." : message }, { status: 500 });
  }
}
