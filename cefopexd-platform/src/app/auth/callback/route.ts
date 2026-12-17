import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_IDENTITE, lireIdentite } from "@/lib/identite";
import { COOKIE_ADHESION, appliquerAdhesion, lireAdhesion } from "@/lib/adhesion";
import { signalerAdhesion } from "@/lib/adhesion-notif";

/* =============================================
   RETOUR DE GOOGLE : échange le code contre une session,
   puis renvoie l'utilisateur vers la page demandée.
   Le compte est créé automatiquement à la première connexion.
   - Adhésion simple (cookie) : le membre obtient tout de suite son espace.
   - Création « étudiant » (cookie d'identité) : le profil est ensuite complété.
   - Sans indication : la personne choisit son parcours (/rejoindre).
   ============================================= */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/mon-espace";
  // N'accepte que des chemins internes (évite les redirections vers un autre site)
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/mon-espace";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: profil } = user
        ? await supabase.from("profils").select("profil_complet, role").eq("id", user.id).maybeSingle()
        : { data: null };
      const magasin = await cookies();

      // Adhésion simple saisie avant Google
      const adhesion = lireAdhesion(magasin.get(COOKIE_ADHESION)?.value);
      if (adhesion) {
        magasin.delete(COOKIE_ADHESION);
        if (user && profil && ["visiteur", "membre"].includes(profil.role)) {
          const { data, error: erreurAdhesion } = await appliquerAdhesion(supabase, adhesion);
          if (!erreurAdhesion) {
            await signalerAdhesion(adhesion, (data as { demande?: string | null } | null)?.demande ?? null);
            return NextResponse.redirect(`${origin}/mon-espace?bienvenue=membre`);
          }
          console.error("Adhésion non enregistrée :", erreurAdhesion.message);
        } else if (profil?.profil_complet) {
          return NextResponse.redirect(`${origin}${safeNext}`);
        }
      }

      // Identité saisie avant Google (création de compte étudiant) : enregistrée dans le profil
      const identite = lireIdentite(magasin.get(COOKIE_IDENTITE)?.value);
      if (identite) {
        magasin.delete(COOKIE_IDENTITE);
        if (user && profil && !profil.profil_complet) {
          const { error: erreurProfil } = await supabase.from("profils").update(identite).eq("id", user.id);
          if (erreurProfil) console.error("Identité non enregistrée :", erreurProfil.message);
        }
      }
      if (profil && !profil.profil_complet) {
        const destination = identite || safeNext.startsWith("/inscription")
          ? `/mon-compte/completer?next=${encodeURIComponent(safeNext)}`
          : `/rejoindre?next=${encodeURIComponent(safeNext)}`;
        return NextResponse.redirect(`${origin}${destination}`);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
    console.error("Connexion Google : échec de l'échange du code", error.message);
  }

  return NextResponse.redirect(`${origin}/connexion?erreur=1&next=${encodeURIComponent(safeNext)}`);
}
