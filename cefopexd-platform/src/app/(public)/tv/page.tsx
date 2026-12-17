import type { Metadata } from "next";
import { getSession, roleActif } from "@/lib/session";
import { CHAMPS_CONTENU, type ContenuTV, type DirectTV, type MessageBandeau } from "@/lib/tv";
import { ROLES_PERSONNEL } from "@/lib/roles";
import EcranTV from "@/components/tv/EcranTV";

export const metadata: Metadata = {
  title: "CeFoPExD TV — la chaîne du centre",
  description: "Regardez CeFoPExD TV : présentation du centre et des filières, actualités, œuvres des étudiants et événements en direct.",
  openGraph: { title: "CeFoPExD TV", description: "La chaîne du CeFoPExD : vidéos, actualités et directs.", images: ["/images/campus-cefopexd.jpg"] },
};
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ v?: string }> };

/* =============================================
   CEFOPEXD TV (public) : la chaîne du centre
   ============================================= */
export default async function TVPage({ searchParams }: Props) {
  const { v } = await searchParams;
  const { supabase, profil } = await getSession();
  const [{ data: contenus }, { data: bandeau }, { data: directs }] = await Promise.all([
    supabase.from("tv_contenus").select(CHAMPS_CONTENU).eq("statut", "publie")
      .order("ordre", { ascending: false }).order("publie_le", { ascending: false }).limit(200),
    supabase.from("tv_bandeau").select("id, texte, position, lien, actif, ordre, fin").eq("actif", true).order("ordre", { ascending: false }),
    supabase.rpc("tv_direct"),
  ]);
  const role = roleActif(profil);
  const admin = !!role && ["dg", "admin", "webmaster", "secretaire"].includes(role);
  const peutProposer = !!profil && profil.statut === "valide" && (role === "apprenant" || (!!role && ROLES_PERSONNEL.includes(role)));
  // Les contenus « À la une » passent en premier
  const liste = ((contenus ?? []) as ContenuTV[]).sort((a, b) => Number(b.etiquette === "une") - Number(a.etiquette === "une"));
  return (
    <main className="tv-main">
      <EcranTV contenus={liste} bandeau={(bandeau ?? []) as MessageBandeau[]} directs={(directs ?? []) as DirectTV[]} initial={v ?? null} peutProposer={peutProposer && !admin} admin={admin} moi={profil?.statut === "valide" ? profil.id : null} />
    </main>
  );
}
