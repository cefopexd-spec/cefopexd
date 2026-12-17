import { NextResponse, type NextRequest } from "next/server";
import { IngressInput } from "livekit-server-sdk";
import { getSession } from "@/lib/session";
import { MESSAGE_LIVEKIT_MANQUANT, ingressService } from "@/lib/livekit";

export const dynamic = "force-dynamic";

/* =============================================
   CeFoPExD Visio — STUDIO : diffuser depuis OBS, vMix, un encodeur ou une régie HDMI
   L'animateur crée une entrée RTMP (ou WHIP) : on colle l'adresse et la clé dans OBS
   (Paramètres → Stream → Service « Personnalisé »), la diffusion apparaît dans la salle.
   ============================================= */
export async function POST(req: NextRequest) {
  const ingress = ingressService();
  if (!ingress) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session, action, type, id } = (await req.json().catch(() => ({}))) as {
    session?: string; action?: "liste" | "creer" | "supprimer"; type?: "rtmp" | "whip"; id?: string;
  };
  const { supabase, user } = await getSession();
  if (!user || !session) return NextResponse.json({ erreur: "Requête invalide." }, { status: 400 });
  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Réservé aux animateurs." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("salle").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });

  try {
    const liste = async () =>
      (await ingress.listIngress({ roomName: s.salle })).map((i) => ({
        id: i.ingressId, nom: i.name, type: i.inputType === IngressInput.WHIP_INPUT ? "whip" : "rtmp",
        url: i.url, cle: i.streamKey, etat: i.state?.status ?? 0,
      }));
    if (action === "creer") {
      const existantes = await liste();
      if (existantes.length >= 2) return NextResponse.json({ erreur: "Deux entrées studio au maximum par salle." }, { status: 400 });
      const n = existantes.length + 1;
      await ingress.createIngress(type === "whip" ? IngressInput.WHIP_INPUT : IngressInput.RTMP_INPUT, {
        name: `Studio ${n}`, roomName: s.salle, participantIdentity: `studio-${n}-${Date.now().toString(36)}`, participantName: `Studio ${n} (OBS)`,
        participantMetadata: JSON.stringify({ studio: true }),
      });
    } else if (action === "supprimer" && id) {
      const existantes = await liste();
      if (!existantes.some((i) => i.id === id)) return NextResponse.json({ erreur: "Entrée introuvable." }, { status: 404 });
      await ingress.deleteIngress(id);
    }
    return NextResponse.json({ entrees: await liste() });
  } catch (e) {
    return NextResponse.json({ erreur: e instanceof Error ? e.message : "Studio indisponible." }, { status: 500 });
  }
}
