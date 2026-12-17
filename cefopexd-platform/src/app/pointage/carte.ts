import type { SupabaseClient } from "@supabase/supabase-js";
import { urlsPhotos } from "@/lib/fichiers";
import { ROLES_PERSONNEL, roleLabel, type Role } from "@/lib/roles";
import type { CarteMembre } from "@/lib/pointage-local";

type Profil = { id: string; prenom?: string | null; nom?: string | null; pseudo?: string | null; role?: string | null; service?: string | null; fonction?: string | null; photo_path?: string | null; photo_url?: string | null };

/* Carte du membre affichée sur la preuve de pointage (gardée ensuite sur le téléphone) */
export async function carteDuMembre(supabase: SupabaseClient, profil: Profil, role: string | null): Promise<CarteMembre | null> {
  const personnel = !!role && ROLES_PERSONNEL.includes(role as Role);
  const [{ data: apprenant }, photos] = await Promise.all([
    personnel
      ? Promise.resolve({ data: null })
      : supabase.from("apprenants").select("matricule, filieres(nom)").eq("profil_id", profil.id).eq("statut", "actif").maybeSingle(),
    urlsPhotos(supabase, [profil.photo_path]),
  ]);
  if (!personnel && !apprenant) return null;
  const filiere = (apprenant?.filieres as unknown as { nom: string } | null)?.nom;
  return {
    uid: profil.id,
    nom: [profil.prenom, profil.nom].filter(Boolean).join(" ") || profil.pseudo || "Membre",
    statut: personnel ? profil.fonction || roleLabel(role!) : "Apprenant",
    detail: personnel ? profil.service || "Personnel du centre" : filiere || "Apprenant du centre",
    matricule: (apprenant?.matricule as string | undefined) ?? null,
    photo: (profil.photo_path && photos.get(profil.photo_path)) || profil.photo_url || null,
    categorie: personnel ? "personnel" : "apprenant",
  };
}
