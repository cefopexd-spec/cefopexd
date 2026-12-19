import type { SupabaseClient } from "@supabase/supabase-js";
import { SECTIONS_GESTION } from "@/lib/roles";

/* =============================================
   COMPTEURS ROUGES DU MENU DE GESTION
   - « à traiter » : ce qui attend vraiment une action (disparaît une fois traité)
   - « non lues » : notifications non lues qui mènent à la rubrique
   Le chiffre affiché est le plus grand des deux (une même demande crée souvent
   aussi une notification : on ne la compte pas deux fois).
   ============================================= */
export type Badge = { n: number; aTraiter: number; nonLues: number };
export type Lien = { key: string; label: string; href: string };

/* La rubrique d'un lien de notification : le préfixe le plus long qui correspond */
export function rubriqueDuLien(lien: string | null, liens: Lien[]): string | null {
  if (!lien) return null;
  const chemin = lien.split(/[?#]/)[0];
  let meilleure: Lien | null = null;
  for (const l of liens) {
    if (l.href === "/gestion" ? chemin === "/gestion" : chemin === l.href || chemin.startsWith(`${l.href}/`)) {
      if (!meilleure || l.href.length > meilleure.href.length) meilleure = l;
    }
  }
  return meilleure?.key ?? null;
}

export async function compteursGestion(supabase: SupabaseClient, uid: string, role: string, liens: Lien[]) {
  const a = new Set(liens.map((l) => l.key));
  const compter = (table: string) => supabase.from(table).select("id", { count: "exact", head: true });
  const aTraiter: Record<string, number> = {};

  const [notifs, comptes, inscriptions, demandes, publications, rapports, validations] = await Promise.all([
    supabase.from("notifications").select("lien").eq("destinataire_id", uid).eq("lu", false).limit(1000),
    a.has("comptes") ? compter("profils").eq("statut", "en_attente").eq("profil_complet", true) : null,
    a.has("inscriptions") ? supabase.from("inscriptions").select("statut").in("statut", ["en_attente", "en_traitement", "dossier_complet", "transmis_admin"]) : null,
    a.has("demandes") ? compter("demandes").eq("statut", "soumise") : null,
    a.has("publications") && ["dg", "pedagogique"].includes(role) ? compter("publications").eq("statut", "soumise") : null,
    a.has("rapports") && role === "dg" ? compter("rapports").eq("statut", "soumis") : null,
    a.has("validations") ? supabase.rpc("comptes_a_valider") : null,
  ]);

  if (comptes) aTraiter.comptes = comptes.count ?? 0;
  if (demandes) aTraiter.demandes = demandes.count ?? 0;
  if (publications) aTraiter.publications = publications.count ?? 0;
  if (rapports) aTraiter.rapports = rapports.count ?? 0;
  if (inscriptions?.data) {
    // Chaque rôle ne compte que les dossiers qu'il doit faire avancer
    const siens: Record<string, string[]> = {
      secretaire: ["en_attente", "en_traitement"],
      webmaster: ["en_attente"],
      admin: ["en_attente", "en_traitement", "transmis_admin"],
      dg: ["en_attente", "en_traitement", "dossier_complet", "transmis_admin"],
    };
    const ok = siens[role] ?? [];
    aTraiter.inscriptions = (inscriptions.data as { statut: string }[]).filter((i) => ok.includes(i.statut)).length;
  }
  if (validations?.data) {
    const liste = validations.data as { statut: string; circuit: string }[];
    aTraiter.validations = liste.filter((c) => c.statut === "en_attente" && (role === "dg" || c.circuit === "rapide")).length;
  }

  const nonLues: Record<string, number> = {};
  let total = 0;
  for (const n of (notifs.data ?? []) as { lien: string | null }[]) {
    total++;
    const k = rubriqueDuLien(n.lien, liens);
    if (k) nonLues[k] = (nonLues[k] ?? 0) + 1;
  }

  const badges: Record<string, Badge> = {};
  for (const l of liens) {
    const t = aTraiter[l.key] ?? 0;
    const nl = nonLues[l.key] ?? 0;
    if (t || nl) badges[l.key] = { n: Math.max(t, nl), aTraiter: t, nonLues: nl };
  }
  return { badges, totalNonLues: total };
}

/* Les rubriques du menu de gestion pour un rôle */
export function liensGestion(autorisees: string[]): Lien[] {
  return [
    ...SECTIONS_GESTION.filter((s) => autorisees.includes(s.key)).map(({ key, label, href }) => ({ key, label, href })),
    { key: "messagerie", label: "Messagerie & appels", href: "/messagerie" },
    { key: "classe", label: "Cours en ligne & directs", href: "/classe" },
    { key: "monpointage", label: "Mon pointage", href: "/pointage" },
  ];
}
