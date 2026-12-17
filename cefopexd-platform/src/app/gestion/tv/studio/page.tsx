import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { CHAMPS_CONTENU, type ContenuTV } from "@/lib/tv";
import StudioVideo from "./StudioVideo";

export const metadata: Metadata = { title: "Studio vidéo — CeFoPExD TV" };
type Props = { searchParams: Promise<{ id?: string; mode?: string }> };

/* Studio de production vidéo de CeFoPExD TV */
export default async function StudioPage({ searchParams }: Props) {
  const p = await searchParams;
  const { supabase, role } = await requireGestion("tv");
  const { data } = p.id ? await supabase.from("tv_contenus").select(CHAMPS_CONTENU).eq("id", p.id).maybeSingle() : { data: null };
  return (
    <>
      <div className="g-page-head">
        <Link href="/gestion/tv" className="tv-retour"><ArrowLeft size={16} /> CeFoPExD TV</Link>
        <h1>{data ? "Modifier la vidéo" : "Studio vidéo"}</h1>
        <p>Assemblez des scènes (image ou vidéo, titre, texte, couleur du logo), prévisualisez, exportez le fichier et publiez sur la chaîne avec une étiquette À la une, Actualité ou Nouveau.</p>
      </div>
      <StudioVideo key={data?.id ?? "nouveau"} contenu={(data as ContenuTV | null) ?? null} modeImport={p.mode === "import"} publieur={["dg", "admin"].includes(role)} />
    </>
  );
}
