import { type NextRequest } from "next/server";
import { getSession, roleActif } from "@/lib/session";
import { roleLabel, sectionsAutorisees, serviceParDefaut } from "@/lib/roles";

export const dynamic = "force-dynamic";

/* Export CSV (ouvrable dans Excel) : bilan ou détail jour par jour */
export async function GET(req: NextRequest) {
  const { supabase, profil } = await getSession();
  const role = roleActif(profil);
  if (!profil || !role || !sectionsAutorisees(role, profil.sections).includes("pointage")) return new Response("Accès refusé.", { status: 403 });
  const q = req.nextUrl.searchParams;
  const debut = q.get("debut") ?? "";
  const fin = q.get("fin") ?? "";
  const cat = q.get("cat") === "apprenant" ? "apprenant" : "personnel";
  const detail = q.get("detail") === "1";

  const cellule = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  let lignes: unknown[][] = [];
  if (detail) {
    const { data } = await supabase.rpc("statuts_pointage", { p_debut: debut, p_fin: fin, p_categorie: cat });
    const heure = (d: string | null) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "");
    lignes = [["Jour", "Nom", "Prénom", "Matricule", "Service / filière", "Heure prévue", "Arrivée", "Départ", "Retard (min)", "Situation", "Motif"],
      ...((data ?? []) as Record<string, string & number>[]).map((l) => [l.jour, l.nom, l.prenom, l.matricule, cat === "personnel" ? l.service || serviceParDefaut(l.role) : l.filiere,
        String(l.heure_prevue ?? "").slice(0, 5), heure(l.arrivee), heure(l.depart), l.retard_min, l.statut, l.motif])];
  } else {
    const { data } = await supabase.rpc("bilan_pointage", { p_debut: debut, p_fin: fin, p_categorie: cat });
    lignes = [["Nom", "Prénom", "Matricule / fonction", "Service / filière", "Jours ouvrés", "Présences", "Retards", "Minutes de retard", "Absences", "Permissions", "Départs anticipés", "Minutes de présence"],
      ...((data ?? []) as Record<string, string & number>[]).map((l) => [l.nom, l.prenom, cat === "personnel" ? roleLabel(l.role) : l.matricule,
        cat === "personnel" ? l.service || serviceParDefaut(l.role) : l.filiere, l.jours_ouvres, l.presents, l.retards, l.minutes_retard,
        l.absences, l.permissions, l.departs_anticipes, l.minutes_travail])];
  }
  const csv = "﻿" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pointage-${cat}-${debut}-${fin}.csv"`,
    },
  });
}
