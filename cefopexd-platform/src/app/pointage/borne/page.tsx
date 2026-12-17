import { redirect } from "next/navigation";
import { requireProfil, roleActif } from "@/lib/session";
import Borne, { type Passage } from "./Borne";

export const metadata = { title: "Borne de pointage" };

/* =============================================
   BORNE DE POINTAGE — écran installé à l'entrée du centre
   (tablette, télévision ou ordinateur connecté avec un compte de la direction,
   de l'administration ou du secrétariat)
   ============================================= */
export default async function BornePage() {
  const { supabase, profil } = await requireProfil("/pointage/borne");
  const role = roleActif(profil);
  if (!role || !["dg", "admin", "secretaire", "surveillant"].includes(role)) redirect("/pointage?borne=refusee");

  const aujourdhui = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lome" });
  const [{ data: profils }, { data: apprenants }, { data: pointages }] = await Promise.all([
    supabase.from("profils").select("id, prenom, nom").eq("statut", "valide"),
    supabase.from("apprenants").select("id, prenom, nom").eq("statut", "actif"),
    supabase.from("pointages").select("id, profil_id, apprenant_id, arrivee, depart, retard_min, updated_at").eq("jour", aujourdhui).order("updated_at", { ascending: false }).limit(200),
  ]);
  const noms: Record<string, string> = {};
  for (const p of profils ?? []) noms[p.id] = [p.prenom, p.nom].filter(Boolean).join(" ");
  for (const a of apprenants ?? []) noms[a.id] = `${a.prenom} ${a.nom}`;

  return <Borne noms={noms} initiaux={(pointages ?? []) as Passage[]} jour={aujourdhui} />;
}
