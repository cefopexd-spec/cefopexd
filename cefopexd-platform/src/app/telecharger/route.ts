import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LOGICIELS, publications } from "@/lib/logiciels";

export const dynamic = "force-dynamic";

/* =============================================
   TÉLÉCHARGEMENT D'UN LOGICIEL CEFOPEXD : compté dans les statistiques, puis envoi du fichier
   /telecharger?l=cefopexd-live&f=<numéro du fichier>
   ============================================= */
export async function GET(req: NextRequest) {
  const l = LOGICIELS.find((x) => x.id === req.nextUrl.searchParams.get("l"));
  const fichier = l?.fichiers[Number(req.nextUrl.searchParams.get("f"))];
  if (!l || !fichier) return NextResponse.redirect(new URL("/logiciels", req.url));
  const pub = (await publications())[l.id];
  const cible = pub?.fichiers.find((x) => x.fichier === fichier || x.fichier.libelle === fichier.libelle);
  if (!cible) return NextResponse.redirect(new URL("/logiciels", req.url));
  try {
    const supabase = await createClient();
    await supabase.rpc("enregistrer_evenement_logiciel", {
      p_logiciel: l.id, p_plateforme: fichier.plateforme, p_type: "telechargement",
      p_visiteur: req.cookies.get("cefopexd-appareil")?.value ?? null, p_version: pub?.version ?? null,
    });
  } catch { /* le téléchargement passe avant la statistique */ }
  return NextResponse.redirect(new URL(cible.url, req.url), 302);
}
