import { NextResponse, type NextRequest } from "next/server";
import { getSession, roleActif } from "@/lib/session";
import { LIMITE_R2, LIMITE_SUPABASE, lienEnvoiR2, nomSur, r2Config } from "@/lib/stockage";

export const dynamic = "force-dynamic";

/* =============================================
   PRÉPARATION D'UN ENVOI DE FICHIER
   Le navigateur envoie ensuite le fichier directement (R2 ou Supabase),
   sans passer par le serveur : pas de limite de taille de Vercel.
   ============================================= */
export async function POST(req: NextRequest) {
  const { contexte, id, nom, type, taille } = (await req.json().catch(() => ({}))) as {
    contexte?: "conversation" | "session" | "tv" | "cours"; id?: string; nom?: string; type?: string; taille?: number;
  };
  const { supabase, user, profil } = await getSession();
  if (!user || !roleActif(profil)) return NextResponse.json({ erreur: "Connectez-vous avec un compte validé." }, { status: 401 });
  if (!id || !nom || !taille || !["conversation", "session", "tv", "cours"].includes(contexte ?? "")) {
    return NextResponse.json({ erreur: "Fichier invalide." }, { status: 400 });
  }

  if (contexte === "tv") {
    // CeFoPExD TV : la gestion importe ses vidéos ; un membre validé propose son œuvre (validée ensuite)
    const { data: gere } = await supabase.rpc("peut_contribuer_tv");
    if (id !== (gere ? "chaine" : "oeuvre")) return NextResponse.json({ erreur: "Envoi refusé." }, { status: 403 });
    if (!/^(video|image|audio)\//.test(type ?? "")) return NextResponse.json({ erreur: "Seuls les vidéos, les images et les sons sont acceptés." }, { status: 415 });
  } else if (contexte === "cours") {
    // Campus : l'enseignant dépose ses contenus, l'étudiant ses travaux et pièces jointes
    const { data: acces } = await supabase.rpc("acces_cours", { p_cours: id });
    if (!acces) return NextResponse.json({ erreur: "Ce cours ne vous est pas ouvert." }, { status: 403 });
  } else if (contexte === "conversation") {
    const { data } = await supabase.from("conversations").select("id").eq("id", id).maybeSingle();
    if (!data) return NextResponse.json({ erreur: "Discussion introuvable." }, { status: 403 });
  } else {
    const { data: acces } = await supabase.rpc("acces_session", { p_session: id });
    if (acces !== "animateur") return NextResponse.json({ erreur: "Seuls les animateurs déposent des supports de cours." }, { status: 403 });
  }

  const cle = `${contexte}/${id}/${user.id}/${Date.now()}-${nomSur(nom)}`;
  const mime = type || "application/octet-stream";
  if (r2Config()) {
    if (taille > LIMITE_R2) return NextResponse.json({ erreur: "Fichier trop volumineux (500 Mo maximum)." }, { status: 413 });
    return NextResponse.json({ stockage: "r2", cle, url: await lienEnvoiR2(cle, mime), type: mime });
  }
  if (taille > LIMITE_SUPABASE) return NextResponse.json({ erreur: "Fichier trop volumineux (50 Mo maximum pour le moment)." }, { status: 413 });
  return NextResponse.json({ stockage: "supabase", cle, bucket: "messagerie", type: mime });
}
