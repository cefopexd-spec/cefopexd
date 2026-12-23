import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { MAX_CAMERAS, MESSAGE_LIVEKIT_MANQUANT, compteDe, creerJetonCamera, creerJetonCameraPerso, livekitConfig, salleService } from "@/lib/livekit";
import { adminClient } from "@/lib/supabase/admin";
import { creerCodeCamera, creerCodeCameraPerso, lireCodeCamera } from "@/lib/codeCamera";

/* Le participant est-il dans la salle, admis et autorisé à publier ? */
async function participantAdmis(salle: string, identite: string) {
  const salles = salleService();
  if (!salles) return null;
  const liste = await salles.listParticipants(salle).catch(() => []);
  const p = liste.find((x) => x.identity === identite);
  if (!p || p.attributes?.attente === "1" || p.permission?.canPublish === false) return null;
  return p;
}

export const dynamic = "force-dynamic";

/* =============================================
   CeFoPExD Visio — CAMÉRAS SUPPLÉMENTAIRES (jusqu'à 8 par salle)
   L'animateur obtient un lien (et son QR code) : on l'ouvre sur un téléphone,
   un iPhone ou un autre ordinateur, qui devient une caméra de la salle.
   Le jeton voyage après le « # » du lien : il n'est jamais envoyé à un serveur.
   ============================================= */
export async function POST(req: NextRequest) {
  if (!livekitConfig()) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const { session, emplacement, perso, identite } = (await req.json().catch(() => ({}))) as {
    session?: string; emplacement?: number; perso?: boolean; identite?: string;
  };

  // Mon téléphone comme caméra : tout participant admis qui a le droit de parler
  if (perso) {
    if (!session || !identite || identite.length > 80) return NextResponse.json({ erreur: "Requête invalide." }, { status: 400 });
    const admin = adminClient();
    if (!admin) return NextResponse.json({ erreur: "Service indisponible." }, { status: 503 });
    const { user } = await getSession();
    // Un membre ne demande que pour lui-même ; un invité sans compte a une identité sans « . »
    if (user ? compteDe(identite) !== user.id : identite.includes(".")) return NextResponse.json({ erreur: "Participant invalide." }, { status: 403 });
    const { data: s } = await admin.from("sessions_live").select("salle, duree_min, exclus").eq("id", session).maybeSingle();
    if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });
    if ((s.exclus as string[]).includes(compteDe(identite))) return NextResponse.json({ erreur: "Vous avez été retiré(e) de cette session." }, { status: 403 });
    if (!(await participantAdmis(s.salle, identite))) {
      return NextResponse.json({ erreur: "Il faut être admis dans la salle, avec la permission de parler, pour ajouter votre téléphone." }, { status: 403 });
    }
    const code = creerCodeCameraPerso(livekitConfig()!.secret, session, identite, Math.min(30, Math.ceil(s.duree_min / 60) + 3));
    return NextResponse.json({ lien: `${req.nextUrl.origin}/live-camera?c=${code}` });
  }

  const n = Number(emplacement);
  if (!session || !Number.isInteger(n) || n < 1 || n > MAX_CAMERAS) return NextResponse.json({ erreur: "Emplacement de caméra invalide." }, { status: 400 });
  const { supabase, user } = await getSession();
  if (!user) return NextResponse.json({ erreur: "Connectez-vous." }, { status: 401 });
  const { data: acces } = await supabase.rpc("acces_session", { p_session: session });
  if (acces !== "animateur") return NextResponse.json({ erreur: "Seuls les animateurs ajoutent des caméras." }, { status: 403 });
  const { data: s } = await supabase.from("sessions_live").select("salle, titre, duree_min").eq("id", session).single();
  if (!s) return NextResponse.json({ erreur: "Session introuvable." }, { status: 404 });
  const dureeH = Math.min(30, Math.ceil(s.duree_min / 60) + 3);
  // Lien court (QR code léger, lu par n'importe quel appareil photo) : le jeton est fabriqué à l'ouverture
  if (adminClient()) {
    const code = creerCodeCamera(livekitConfig()!.secret, session, n, dureeH);
    return NextResponse.json({ lien: `${req.nextUrl.origin}/live-camera?c=${code}` });
  }
  const { jeton, url } = await creerJetonCamera(s.salle, n, user.id, dureeH);
  const fragment = new URLSearchParams({ j: jeton, u: url, n: String(n), t: s.titre }).toString();
  return NextResponse.json({ lien: `${req.nextUrl.origin}/live-camera#${fragment}` });
}

/* Ouverture d'un lien court sur le téléphone-caméra : code signé → jeton de la caméra */
export async function GET(req: NextRequest) {
  const c = livekitConfig();
  if (!c) return NextResponse.json({ erreur: MESSAGE_LIVEKIT_MANQUANT }, { status: 503 });
  const lu = lireCodeCamera(c.secret, req.nextUrl.searchParams.get("c") ?? "");
  if ("erreur" in lu) return NextResponse.json({ erreur: lu.erreur }, { status: 400 });
  const admin = adminClient();
  if (!admin) return NextResponse.json({ erreur: "Service indisponible." }, { status: 503 });
  const { data: s } = await admin.from("sessions_live").select("salle, titre, duree_min, animateur_id, statut").eq("id", lu.session).maybeSingle();
  if (!s) return NextResponse.json({ erreur: "Réunion introuvable." }, { status: 404 });
  if (s.statut === "annulee") return NextResponse.json({ erreur: "Cette réunion a été annulée." }, { status: 410 });
  if (lu.identite) {
    const proprio = await participantAdmis(s.salle, lu.identite);
    if (!proprio) {
      return NextResponse.json({ erreur: "Restez dans la salle sur votre ordinateur (ou votre autre appareil), puis scannez à nouveau le QR code." }, { status: 409 });
    }
    const nom = proprio.name || "participant";
    const { jeton, url } = await creerJetonCameraPerso(s.salle, lu.identite, nom, Math.min(30, Math.ceil(s.duree_min / 60) + 3));
    return NextResponse.json({ jeton, url, n: `de ${nom}`, titre: s.titre }, { headers: { "Cache-Control": "no-store" } });
  }
  const { jeton, url } = await creerJetonCamera(s.salle, lu.emplacement, s.animateur_id, Math.min(30, Math.ceil(s.duree_min / 60) + 3));
  return NextResponse.json({ jeton, url, n: String(lu.emplacement), titre: s.titre }, { headers: { "Cache-Control": "no-store" } });
}
