import { NextResponse, type NextRequest } from "next/server";
import { getSession, roleActif } from "@/lib/session";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/* Photo, recto ou verso d'un visiteur : uniquement pour le personnel qui gère le portail
   ?v=<visiteur>&t=photo|recto|verso */
const ROLES = ["dg", "fondateur", "principal", "admin", "secretaire", "surveillant", "pedagogique"];
const COLONNES = { photo: "photo_cle", recto: "recto_cle", verso: "verso_cle" } as const;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const t = (q.get("t") ?? "photo") as keyof typeof COLONNES;
  const id = q.get("v") ?? "";
  if (!COLONNES[t] || !/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ erreur: "Demande invalide." }, { status: 400 });
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!user || !role || !ROLES.includes(role)) return NextResponse.json({ erreur: "Accès refusé." }, { status: 403 });
  // Lecture avec les droits du membre (RLS) : il doit pouvoir voir ce visiteur
  const { data } = await supabase.from("visiteurs").select(COLONNES[t]).eq("id", id).maybeSingle();
  const cle = (data as Record<string, string | null> | null)?.[COLONNES[t]];
  if (!cle) return NextResponse.json({ erreur: "Image indisponible." }, { status: 404 });
  const admin = adminClient() ?? supabase;
  const { data: lien } = await admin.storage.from("visiteurs").createSignedUrl(cle, 600, q.get("dl") === "1" ? { download: `${t}-${id.slice(0, 8)}.jpg` } : undefined);
  if (!lien?.signedUrl) return NextResponse.json({ erreur: "Image indisponible." }, { status: 404 });
  return NextResponse.redirect(lien.signedUrl, { status: 302, headers: { "Cache-Control": "private, max-age=300" } });
}
