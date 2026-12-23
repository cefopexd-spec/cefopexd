import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { appliquerAdhesion, lireAdhesion } from "@/lib/adhesion";
import { signalerAdhesion } from "@/lib/adhesion-notif";

/* =============================================
   CONFIRMATION D'UN COMPTE CRÉÉ AVEC UN E-MAIL
   Le lien reçu par e-mail ouvre la session, puis l'adhésion
   enregistrée dans le compte est appliquée : l'espace est prêt.
   ============================================= */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "signup") as EmailOtpType;
  const next = searchParams.get("next") ?? "/mon-espace";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/mon-espace";

  if (tokenHash) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    // Lien « mot de passe oublié » : la session est ouverte, on va choisir le nouveau mot de passe
    if (!error && data.user && type === "recovery") return NextResponse.redirect(`${origin}${safeNext}`);
    if (!error && data.user) {
      const { data: profil } = await supabase.from("profils").select("profil_complet, role").eq("id", data.user.id).maybeSingle();
      const adhesion = lireAdhesion(data.user.user_metadata?.adhesion);
      if (adhesion && profil && ["visiteur", "membre"].includes(profil.role) && !profil.profil_complet) {
        const { data: res, error: erreurAdhesion } = await appliquerAdhesion(supabase, adhesion);
        if (erreurAdhesion) console.error("Adhésion non enregistrée :", erreurAdhesion.message);
        else await signalerAdhesion(adhesion, (res as { demande?: string | null } | null)?.demande ?? null);
      } else if (profil && !profil.profil_complet) {
        return NextResponse.redirect(`${origin}/rejoindre?next=${encodeURIComponent(safeNext)}`);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
    console.error("Confirmation d'e-mail impossible :", error?.message);
  }
  return NextResponse.redirect(`${origin}/connexion?erreur=lien`);
}
