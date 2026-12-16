import { notFound } from "next/navigation";
import { requireProfil, nomComplet } from "@/lib/session";
import Appel from "./Appel";

export const metadata = { title: "Appel" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ type?: string }> };

/* Appel audio / vidéo d'une discussion (plein écran) */
export default async function AppelPage({ params }: Props) {
  const { id } = await params;
  const { supabase, user, profil } = await requireProfil(`/messagerie/appel/${id}`);
  const { data: appel } = await supabase.from("appels").select("id, type, statut, lance_par, conversation_id, conversations(titre, type)").eq("id", id).maybeSingle();
  if (!appel) notFound();
  const conv = appel.conversations as unknown as { titre: string | null; type: string } | null;
  let titre = conv?.titre ?? "";
  if (!titre) {
    const { data: autres } = await supabase.rpc("annuaire");
    const { data: membres } = await supabase.from("conversation_membres").select("profil_id").eq("conversation_id", appel.conversation_id).neq("profil_id", user.id);
    const ids = new Set((membres ?? []).map((m) => m.profil_id));
    titre = ((autres ?? []) as { id: string; prenom: string | null; nom: string | null; pseudo: string }[])
      .filter((p) => ids.has(p.id)).map((p) => [p.prenom, p.nom].filter(Boolean).join(" ") || p.pseudo).join(", ") || "Appel";
  }
  return (
    <Appel
      id={appel.id}
      type={appel.type as "audio" | "video"}
      statut={appel.statut}
      appelant={appel.lance_par === user.id}
      titre={titre}
      nom={nomComplet(profil) || profil.pseudo}
      retour={`/messagerie/${appel.conversation_id}`}
    />
  );
}
