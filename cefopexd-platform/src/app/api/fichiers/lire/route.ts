import { NextResponse, type NextRequest } from "next/server";
import { getSession, roleActif } from "@/lib/session";
import { lienLectureR2 } from "@/lib/stockage";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/* =============================================
   LECTURE D'UN FICHIER PARTAGÉ (pièce jointe, support, enregistrement)
   Vérifie le droit d'accès puis redirige vers un lien temporaire.
   ?cle=…&s=r2|supabase&nom=…&dl=1
   ============================================= */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const cle = q.get("cle") ?? "";
  const stockage = q.get("s") === "supabase" ? "supabase" : "r2";
  const nom = q.get("nom") ?? undefined;
  const telecharger = q.get("dl") === "1";
  const [contexte, id] = cle.split("/");
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!id || cle.includes("..")) return NextResponse.json({ erreur: "Fichier invalide." }, { status: 400 });

  let autorise = false;
  // CeFoPExD TV : médias de la chaîne publique (clé non devinable : dossier, compte et horodatage)
  if (contexte === "tv") {
    autorise = (id === "chaine" || id === "oeuvre") && cle.split("/").length >= 4;
  } else if (!user || !role) {
    return NextResponse.json({ erreur: "Connectez-vous pour ouvrir ce fichier." }, { status: 401 });
  } else if (contexte === "conversation") {
    const { data } = await supabase.from("conversations").select("id").eq("id", id).maybeSingle();
    autorise = !!data;
  } else if (contexte === "cours") {
    // Contenus du professeur : tout le cours ; travail d'un étudiant : lui-même et l'enseignant
    const { data } = await supabase.rpc("acces_fichier_partage", { p_chemin: cle, p_ecriture: false });
    autorise = data === true;
  } else if (contexte === "session" || contexte === "enregistrements") {
    const { data: acces } = await supabase.rpc("acces_session", { p_session: id });
    autorise = acces === "animateur" || acces === "participant" || ["dg", "admin", "pedagogique", "fondateur"].includes(role ?? "");
  }
  if (!autorise) return NextResponse.json({ erreur: "Accès refusé." }, { status: 403 });

  let url: string | null = null;
  if (stockage === "r2") {
    url = await lienLectureR2(cle, nom, telecharger);
  } else {
    const client = contexte === "tv" ? adminClient() ?? supabase : supabase;
    const { data } = await client.storage.from("messagerie").createSignedUrl(cle, 3600, telecharger ? { download: nom ?? true } : undefined);
    url = data?.signedUrl ?? null;
  }
  if (!url) return NextResponse.json({ erreur: "Fichier indisponible." }, { status: 404 });
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": contexte === "tv" ? "public, max-age=600" : "private, max-age=600" } });
}
