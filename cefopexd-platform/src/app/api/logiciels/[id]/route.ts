import { NextResponse } from "next/server";
import { LOGICIELS, publications } from "@/lib/logiciels";

export const revalidate = 1800;

/* Dernière version d'un logiciel du CeFoPExD (lue par les applications pour proposer la mise à jour) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const logiciel = LOGICIELS.find((l) => l.id === id);
  if (!logiciel) return NextResponse.json({ erreur: "Logiciel inconnu." }, { status: 404 });
  const p = (await publications())[id];
  return NextResponse.json({
    id, nom: logiciel.nom, version: p?.version ?? null, date: p?.date ?? null,
    page: "https://www.cefopexd.com/logiciels#" + id,
    fichiers: (p?.fichiers ?? []).map((f) => ({ plateforme: f.fichier.plateforme, libelle: f.fichier.libelle, url: f.url, taille: f.taille })),
  });
}
