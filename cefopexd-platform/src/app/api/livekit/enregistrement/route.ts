import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { demarrerEnregistrement, egressService } from "@/lib/livekit";

export const dynamic = "force-dynamic";

/* =============================================
   ENREGISTREMENT D'UNE SESSION (vidéo MP4 déposée dans Cloudflare R2)
   ============================================= */
export async function POST(req: NextRequest) {
  const { session, action } = (await req.json().catch(() => ({}))) as { session?: string; action?: "demarrer" | "arreter" };
  const { supabase, user } = await getSession();
  if (!user || !session) return NextResponse.json({ erreur: "Requête invalide." }, { status: 400 });
  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Action réservée aux animateurs." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("id, salle").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });

  try {
    if (action === "demarrer") {
      const { data: enCours } = await supabase.from("session_enregistrements").select("id").eq("session_id", s.id).eq("statut", "en_cours").limit(1);
      if (enCours?.length) return NextResponse.json({ erreur: "Un enregistrement est déjà en cours." }, { status: 409 });
      const cle = `enregistrements/${s.id}/${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`;
      const info = await demarrerEnregistrement(s.salle, cle);
      await supabase.from("session_enregistrements").insert({ session_id: s.id, egress_id: info.egressId, cle_fichier: cle, lance_par: user.id });
      return NextResponse.json({ ok: true, egress: info.egressId });
    }
    if (action === "arreter") {
      const egress = egressService();
      const { data: lignes } = await supabase.from("session_enregistrements").select("id, egress_id").eq("session_id", s.id).eq("statut", "en_cours");
      for (const l of lignes ?? []) {
        if (egress && l.egress_id) await egress.stopEgress(l.egress_id).catch(() => {});
        await supabase.from("session_enregistrements").update({ statut: "termine", fin: new Date().toISOString() }).eq("id", l.id);
      }
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ erreur: "Action inconnue." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ erreur: e instanceof Error ? e.message : "Enregistrement impossible." }, { status: 500 });
  }
}
