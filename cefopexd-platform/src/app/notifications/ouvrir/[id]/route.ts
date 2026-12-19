import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";

/* Ouvre une notification : elle passe en « lue » puis on va à la page concernée */
export async function GET(req: NextRequest, ctx: RouteContext<"/notifications/ouvrir/[id]">) {
  const { id } = await ctx.params;
  const { supabase, user } = await getSession();
  if (!user) return NextResponse.redirect(new URL(`/connexion?next=${encodeURIComponent(req.nextUrl.pathname)}`, req.url));
  const { data } = await supabase
    .from("notifications")
    .update({ lu: true })
    .eq("id", id)
    .eq("destinataire_id", user.id)
    .select("lien")
    .maybeSingle();
  const lien = (data?.lien as string | null) ?? "";
  // Uniquement des liens internes au site
  const cible = lien.startsWith("/") && !lien.startsWith("//") ? lien : req.nextUrl.searchParams.get("retour") === "gestion" ? "/gestion/notifications" : "/mon-espace#notifications";
  return NextResponse.redirect(new URL(cible, req.url));
}
