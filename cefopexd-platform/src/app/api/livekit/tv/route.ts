import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { MESSAGE_LIVEKIT_MANQUANT, creerJetonSpectateur, livekitConfig } from "@/lib/livekit";

export const dynamic = "force-dynamic";

/* =============================================
   CEFOPEXD TV : jeton de spectateur pour un événement public diffusé en direct
   Sans compte ni formulaire ; le spectateur ne publie rien et reste invisible dans la salle.
   ============================================= */
export async function POST(req: NextRequest) {
  if (!livekitConfig()) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session } = (await req.json().catch(() => ({}))) as { session?: string };
  const admin = adminClient();
  if (!admin || !session || !/^[0-9a-f-]{36}$/i.test(session)) return NextResponse.json({ erreur: "Diffusion introuvable." }, { status: 400 });
  const { data: s } = await admin.from("sessions_live").select("salle, statut, acces, diffuser_tv").eq("id", session).maybeSingle();
  if (!s || !s.diffuser_tv || s.acces !== "public") return NextResponse.json({ erreur: "Cet événement n'est pas diffusé sur CeFoPExD TV." }, { status: 403 });
  if (s.statut !== "en_direct") return NextResponse.json({ erreur: "Le direct n'a pas encore commencé.", attente: true }, { status: 425 });
  return NextResponse.json(await creerJetonSpectateur(s.salle));
}
