"use server";

import { redirect } from "next/navigation";
import { getSession, nomComplet, roleActif } from "@/lib/session";
import { ROLES_PERSONNEL } from "@/lib/roles";

type Etat = { erreur?: string; ok?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* =============================================
   CEFOPEXD LIVE — réunion instantanée (personnel)
   ============================================= */
export async function nouvelleReunion(_: Etat, fd: FormData): Promise<Etat> {
  const { supabase, user, profil } = await getSession();
  const role = roleActif(profil);
  if (!user || !role || !ROLES_PERSONNEL.includes(role)) return { erreur: "Seul le personnel du centre ouvre une réunion. Demandez un code à l'organisateur." };
  const acces = ["membres", "personnel", "public"].includes(t(fd, "acces")) ? t(fd, "acces") : "membres";
  const titre = t(fd, "titre") || `Réunion de ${nomComplet(profil) || profil?.pseudo || "CeFoPExD"}`;
  const type = ["reunion", "evenement", "direct", "cours"].includes(t(fd, "type")) ? t(fd, "type") : "reunion";
  const { data, error } = await supabase.from("sessions_live").insert({
    titre: titre.slice(0, 160),
    type,
    acces,
    animateur_id: user.id,
    debut: new Date().toISOString(),
    duree_min: Math.min(720, Math.max(15, Number(t(fd, "duree_min") || 60))),
    // Lien public : la salle d'attente protège la réunion
    salle_attente: acces === "public" || fd.get("salle_attente") === "on",
    micro_coupe_entree: fd.get("micro_coupe") === "on",
    camera_coupee_entree: false,
    participants_parlent: fd.get("mode_conference") !== "on",
    chat_actif: true,
    partage_ecran: fd.get("ecran_tous") === "on" ? "tous" : "animateurs",
  }).select("id").single();
  if (error || !data) return { erreur: error?.message ?? "La réunion n'a pas pu être créée." };
  redirect(`/visio/prete/${data.id}`);
}

/* Rejoindre avec un code (ou un lien collé) */
export async function rejoindreParCode(_: Etat, fd: FormData): Promise<Etat> {
  const code = t(fd, "code");
  if (code.replace(/[^a-zA-Z0-9]/g, "").length < 9) return { erreur: "Saisissez le code à 9 lettres reçu (exemple : kmb-rtx-quz) ou collez le lien d'invitation." };
  const { supabase } = await getSession();
  const { data: id } = await supabase.rpc("session_par_code", { p_code: code });
  if (!id) return { erreur: "Aucune réunion ne correspond à ce code. Vérifiez-le auprès de l'organisateur." };
  redirect(`/classe/${id}/salle`);
}
