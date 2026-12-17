import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { MAX_CAMERAS, MESSAGE_LIVEKIT_MANQUANT, creerJetonCamera, livekitConfig } from "@/lib/livekit";

export const dynamic = "force-dynamic";

/* =============================================
   CeFoPExD Live — CAMÉRAS SUPPLÉMENTAIRES (jusqu'à 8 par salle)
   L'animateur obtient un lien (et son QR code) : on l'ouvre sur un téléphone,
   un iPhone ou un autre ordinateur, qui devient une caméra de la salle.
   Le jeton voyage après le « # » du lien : il n'est jamais envoyé à un serveur.
   ============================================= */
export async function POST(req: NextRequest) {
  if (!livekitConfig()) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session, emplacement } = (await req.json().catch(() => ({}))) as { session?: string; emplacement?: number };
  const n = Number(emplacement);
  if (!session || !Number.isInteger(n) || n < 1 || n > MAX_CAMERAS) return NextResponse.json({ erreur: "Emplacement de caméra invalide." }, { status: 400 });
  const { supabase, user } = await getSession();
  if (!user) return NextResponse.json({ erreur: "Connectez-vous." }, { status: 401 });
  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Seuls les animateurs ajoutent des caméras." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("salle, titre, duree_min").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });
  const { jeton, url } = await creerJetonCamera(s.salle, n, user.id, Math.min(30, Math.ceil(s.duree_min / 60) + 3));
  const fragment = new URLSearchParams({ j: jeton, u: url, n: String(n), t: s.titre }).toString();
  return NextResponse.json({ lien: `${req.nextUrl.origin}/live-camera#${fragment}` });
}
