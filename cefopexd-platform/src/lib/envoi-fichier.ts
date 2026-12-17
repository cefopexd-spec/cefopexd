"use client";

import { createClient } from "@/lib/supabase/client";
import { lienFichierServeur } from "@/lib/lien-fichier";

/* =============================================
   ENVOI DE FICHIERS DEPUIS LE NAVIGATEUR (pièces jointes, supports de cours)
   1. le serveur vérifie le droit et prépare l'envoi ;
   2. le fichier part directement vers Cloudflare R2 (ou Supabase).
   ============================================= */
export type FichierPartage = { cle: string; stockage: "r2" | "supabase"; nom: string; taille: number; mime: string; duree?: number };

export async function envoyerFichier(
  fichier: Blob & { name?: string },
  contexte: "conversation" | "session" | "tv" | "cours",
  id: string,
  onProgres?: (pourcent: number) => void,
  nomForce?: string,
): Promise<FichierPartage> {
  const nom = nomForce || fichier.name || "fichier";
  const prep = await fetch("/api/fichiers/televersement", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contexte, id, nom, type: fichier.type, taille: fichier.size }),
  });
  const p = (await prep.json()) as { erreur?: string; stockage: "r2" | "supabase"; cle: string; url?: string; type: string };
  if (!prep.ok) throw new Error(p.erreur ?? "Envoi refusé.");

  if (p.stockage === "r2" && p.url) {
    await new Promise<void>((ok, ko) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", p.url!);
      xhr.setRequestHeader("Content-Type", p.type);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgres?.(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () => (xhr.status < 300 ? ok() : ko(new Error(`Envoi interrompu (${xhr.status}). Vérifiez la configuration CORS du seau R2.`)));
      xhr.onerror = () => ko(new Error("Envoi impossible : vérifiez votre connexion (ou la configuration CORS du seau R2)."));
      xhr.send(fichier);
    });
  } else {
    onProgres?.(30);
    const { error } = await createClient().storage.from("messagerie").upload(p.cle, fichier, { contentType: p.type, upsert: false });
    if (error) throw new Error(error.message);
  }
  onProgres?.(100);
  return { cle: p.cle, stockage: p.stockage, nom, taille: fichier.size, mime: p.type };
}

export const lienFichier = (f: { cle: string; stockage: string; nom?: string }, telecharger = false) =>
  lienFichierServeur(f.cle, f.stockage, f.nom, telecharger);

export const tailleFichier = (o: number) =>
  o > 1024 * 1024 * 1024 ? `${(o / 1024 / 1024 / 1024).toFixed(1)} Go` : o > 1024 * 1024 ? `${(o / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`;
