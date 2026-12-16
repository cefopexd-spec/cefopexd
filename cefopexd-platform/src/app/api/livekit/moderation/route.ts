import { NextResponse, type NextRequest } from "next/server";
import { TrackSource } from "livekit-server-sdk";
import { getSession } from "@/lib/session";
import { MESSAGE_LIVEKIT_MANQUANT, SOURCES, salleService } from "@/lib/livekit";

export const dynamic = "force-dynamic";

type Action =
  | "couper_micro" | "couper_camera" | "arreter_ecran" | "couper_tous" | "exclure"
  | "donner_parole" | "retirer_parole" | "autoriser_ecran" | "admettre" | "admettre_tous" | "refuser"
  | "baisser_main" | "baisser_toutes" | "promouvoir" | "terminer";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* =============================================
   MODÉRATION D'UNE SALLE (animateurs uniquement)
   Micros, caméras, parole, salle d'attente, exclusion, fin de session
   ============================================= */
export async function POST(req: NextRequest) {
  const salles = salleService();
  if (!salles) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session, action, identite } = (await req.json().catch(() => ({}))) as { session?: string; action?: Action; identite?: string };
  const { supabase, user } = await getSession();
  if (!user || !session || !action) return NextResponse.json({ erreur: "Requête invalide." }, { status: 400 });

  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Action réservée aux animateurs." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("id, salle, exclus, partage_ecran, chat_actif, participants_parlent").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });

  const sourcesParticipant = s.partage_ecran === "tous" ? SOURCES.tout : SOURCES.parole;
  const permission = (parle: boolean, ecran = false) => ({
    canSubscribe: true,
    canPublish: parle,
    canPublishData: s.chat_actif || parle,
    canPublishSources: ecran ? SOURCES.tout : sourcesParticipant,
    canUpdateMetadata: true,
  });

  try {
    const participants = await salles.listParticipants(s.salle);
    const cible = identite ? participants.find((p) => p.identity === identite) : undefined;
    const exigeCible = !["couper_tous", "admettre_tous", "baisser_toutes", "terminer"].includes(action);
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
        for (const p of participants.filter((p) => p.identity !== user.id && p.attributes.role !== "animateur")) {
          await couper(p, TrackSource.MICROPHONE);
        }
        break;
      case "exclure":
      case "refuser":
        await salles.removeParticipant(s.salle, cible!.identity);
        if (action === "exclure") {
          await supabase.from("sessions_live").update({ exclus: [...new Set([...(s.exclus as string[]), cible!.identity])] }).eq("id", s.id);
        }
        break;
      case "donner_parole":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "1", main: "" }, permission: permission(true) });
        break;
      case "retirer_parole":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "0" }, permission: permission(false) });
        break;
      case "autoriser_ecran":
        await salles.updateParticipant(s.salle, cible!.identity, { attributes: { parole: "1", main: "" }, permission: permission(true, true) });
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
        if (!UUID.test(cible!.identity)) return NextResponse.json({ erreur: "Un invité sans compte ne peut pas co-animer." }, { status: 400 });
        await supabase.from("session_participants").upsert({ session_id: s.id, profil_id: cible!.identity, role: "coanimateur" });
        await salles.updateParticipant(s.salle, cible!.identity, {
          attributes: { role: "animateur", parole: "1", main: "", attente: "0" }, permission: permission(true, true),
        });
        break;
      case "terminer":
        await supabase.from("sessions_live").update({ statut: "terminee", fin_reel: new Date().toISOString() }).eq("id", s.id);
        await salles.deleteRoom(s.salle).catch(() => {});
        break;
      default:
        return NextResponse.json({ erreur: "Action inconnue." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Action impossible.";
    return NextResponse.json({ erreur: /not found|does not exist/i.test(message) ? "La salle n'est pas ouverte." : message }, { status: 500 });
  }
}
