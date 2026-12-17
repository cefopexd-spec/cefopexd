import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, roleActif } from "@/lib/session";
import Pointer from "../Pointer";
import { carteDuMembre } from "../carte";

export const metadata = { title: "Pointer" };

type Props = { searchParams: Promise<{ c?: string }> };

/* =============================================
   LIEN DU QR CODE DE LA BORNE : le téléphone ouvre cette page et pointe aussitôt
   ============================================= */
export default async function ScanPage({ searchParams }: Props) {
  const { c } = await searchParams;
  const { supabase, user, profil } = await getSession();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(`/pointage/scan?c=${c ?? ""}`)}`);
  if (!profil?.profil_complet) redirect(`/mon-compte/completer?next=/pointage`);
  const { data: reglages } = await supabase.from("pointage_reglages").select("geo_actif").eq("id", 1).maybeSingle();
  const carte = await carteDuMembre(supabase, profil, roleActif(profil));

  return (
    <div className="pt-page pt-page-scan">
      <Pointer jeton={c} geo={!!reglages?.geo_actif} carte={carte} />
      <Link href="/pointage" className="g-link-btn">Voir mon historique de pointage</Link>
    </div>
  );
}
