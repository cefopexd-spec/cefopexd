"use server";

import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const echec = (e: unknown): Etat => ({ erreur: e instanceof Error ? e.message : "Action impossible." });

/* Heure locale (Lomé = UTC+0) d'un jour donné en horodatage ISO */
const horodatage = (jour: string, hm: string) => (hm ? new Date(`${jour}T${hm}:00Z`).toISOString() : null);

/* =============================================
   CORRECTION MANUELLE D'UNE JOURNÉE (direction et administration)
   ============================================= */
export async function saisirPointage(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase, user } = await assertGestion("pointage", ["dg", "admin"]);
    const jour = t(fd, "jour");
    const categorie = t(fd, "categorie");
    const profil_id = t(fd, "profil_id") || null;
    const apprenant_id = t(fd, "apprenant_id") || null;
    const situation = t(fd, "situation"); // auto | absent | permission | effacer
    const arrivee = horodatage(jour, t(fd, "arrivee"));
    const depart = horodatage(jour, t(fd, "depart"));
    const heurePrevue = t(fd, "heure_prevue");
    const note = t(fd, "note") || null;
    if (!jour || !["personnel", "apprenant"].includes(categorie) || (!profil_id && !apprenant_id)) return { erreur: "Personne ou date manquante." };

    const personne = apprenant_id ?? profil_id!;
    if (situation === "effacer") {
      const { error } = await supabase.from("pointages").delete().eq("personne_id", personne).eq("jour", jour);
      if (error) return { erreur: error.message };
      revalidatePath("/gestion/pointage");
      return { ok: "Pointage effacé." };
    }

    let statut = "present";
    let retard = 0;
    if (situation === "absent" || situation === "permission") statut = situation;
    else if (arrivee && heurePrevue) {
      const prevu = new Date(`${jour}T${heurePrevue.slice(0, 5)}:00Z`).getTime();
      retard = Math.max(0, Math.round((new Date(arrivee).getTime() - prevu) / 60000));
      const { data: r } = await supabase.from("pointage_reglages").select("tolerance_min").eq("id", 1).single();
      if (retard <= (r?.tolerance_min ?? 0)) retard = 0;
      statut = retard > 0 ? "retard" : "present";
    }
    const { error } = await supabase.from("pointages").upsert({
      categorie, profil_id, apprenant_id, jour,
      arrivee: statut === "absent" || statut === "permission" ? null : arrivee,
      depart: statut === "absent" || statut === "permission" ? null : depart,
      heure_prevue: heurePrevue || null,
      retard_min: retard, statut, note,
      methode_arrivee: arrivee ? "manuel" : null, methode_depart: depart ? "manuel" : null,
      saisi_par: user!.id,
    }, { onConflict: "personne_id,jour" });
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/pointage");
    return { ok: "Journée mise à jour." };
  } catch (e) { return echec(e); }
}

/* =============================================
   RÉGLAGES : horaires, tolérance, jours ouvrés, contrôle de la position
   ============================================= */
export async function majReglagesPointage(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg", "admin"]);
    const num = (k: string) => (t(fd, k) === "" ? null : Number(t(fd, k).replace(",", ".")));
    const jours = fd.getAll("jours").map(Number).filter((j) => j >= 1 && j <= 7);
    const geo = fd.get("geo_actif") === "on";
    const lat = num("latitude");
    const lng = num("longitude");
    if (geo && (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng))) {
      return { erreur: "Indiquez la latitude et la longitude du centre pour activer le contrôle de position." };
    }
    const { error } = await supabase.from("pointage_reglages").update({
      heure_debut_personnel: t(fd, "heure_debut_personnel"),
      heure_fin_personnel: t(fd, "heure_fin_personnel"),
      heure_debut_apprenants: t(fd, "heure_debut_apprenants"),
      heure_fin_apprenants: t(fd, "heure_fin_apprenants"),
      tolerance_min: num("tolerance_min") ?? 10,
      rotation_s: num("rotation_s") ?? 30,
      jours: jours.length ? jours : [1, 2, 3, 4, 5],
      geo_actif: geo, latitude: lat, longitude: lng, rayon_m: num("rayon_m") ?? 300,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/pointage");
    return { ok: "Réglages enregistrés." };
  } catch (e) { return echec(e); }
}

export async function majHorairesFilieres(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg", "admin"]);
    for (const id of fd.getAll("filiere_id").map(String)) {
      const { error } = await supabase.from("filieres").update({
        departement: t(fd, `departement_${id}`) || null,
        heure_debut: t(fd, `debut_${id}`) || null,
        heure_fin: t(fd, `fin_${id}`) || null,
      }).eq("id", id);
      if (error) return { erreur: error.message };
    }
    revalidatePath("/gestion/pointage");
    return { ok: "Départements et horaires des filières enregistrés." };
  } catch (e) { return echec(e); }
}

export async function majServices(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg", "admin"]);
    for (const id of fd.getAll("profil_id").map(String)) {
      const { error } = await supabase.rpc("definir_service", { p_profil: id, p_service: t(fd, `service_${id}`) });
      if (error) return { erreur: error.message };
    }
    revalidatePath("/gestion/pointage");
    return { ok: "Services du personnel enregistrés." };
  } catch (e) { return echec(e); }
}

export async function renouvelerSecret(_: Etat): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg"]);
    const { error } = await supabase.rpc("renouveler_secret_pointage");
    if (error) return { erreur: error.message };
    return { ok: "Nouveau secret généré : réimprimez les badges, les anciens ne fonctionnent plus." };
  } catch (e) { return echec(e); }
}

/* Affiches de pointage : nouvelle version, les anciennes affiches ne fonctionnent plus */
export async function renouvelerAffiches(_: Etat): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg", "admin"]);
    const { error } = await supabase.rpc("renouveler_affiches");
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/pointage/affiches");
    return { ok: "Nouvelles affiches générées : imprimez-les et remplacez les anciennes, qui ne fonctionnent plus." };
  } catch (e) { return echec(e); }
}

/* =============================================
   RESPONSABLE DES RESSOURCES HUMAINES (désigné par le DG)
   Il valide les permissions du personnel et des professeurs ; il reçoit l'accès
   à la rubrique « Permissions & retards ». Sans désignation : le RAF (administration).
   ============================================= */
export async function designerRH(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage", ["dg"]);
    const id = t(fd, "responsable_rh") || null;
    if (id) {
      const { data: p } = await supabase.from("profils").select("id, role, sections").eq("id", id).eq("statut", "valide").maybeSingle();
      if (!p) return { erreur: "Membre introuvable ou compte non validé." };
      // Accès à la rubrique des permissions s'il a des rubriques personnalisées
      const sections = p.sections as string[] | null;
      if (sections && !sections.includes("demandes")) {
        const { error: e } = await supabase.from("profils").update({ sections: [...sections, "demandes"] }).eq("id", id);
        if (e) return { erreur: e.message };
      }
      if (!sections) {
        const { sectionsAutorisees } = await import("@/lib/roles");
        const base = sectionsAutorisees(p.role as string, null) as string[];
        if (!base.includes("demandes")) {
          const { error: e } = await supabase.from("profils").update({ sections: [...base, "demandes"] }).eq("id", id);
          if (e) return { erreur: e.message };
        }
      }
    }
    const { error } = await supabase.from("pointage_reglages").update({ responsable_rh: id, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/pointage/reglages");
    revalidatePath("/gestion/demandes");
    return { ok: id ? "Responsable des ressources humaines enregistré : il valide désormais les permissions du personnel." : "Aucun responsable désigné : l'administration (RAF) valide les permissions du personnel." };
  } catch (e) { return echec(e); }
}

/* Rapport du jour enregistré à la demande (le soir, il est fait automatiquement à 21 h) */
export async function genererRapportJour(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await assertGestion("pointage");
    const { error } = await supabase.rpc("generer_rapport_pointage", { p_jour: t(fd, "jour") || null, p_notifier: false });
    if (error) return { erreur: error.message };
    revalidatePath("/gestion/pointage/journal");
    return { ok: "Rapport enregistré." };
  } catch (e) { return echec(e); }
}
