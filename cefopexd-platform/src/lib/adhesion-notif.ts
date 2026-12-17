import { notifierParEmail } from "@/lib/email";
import { nomComplet } from "@/lib/session";
import type { Adhesion } from "@/lib/adhesion";

/* E-mail à la Direction après une adhésion (serveur uniquement).
   La notification dans l'espace de gestion est créée par la base (fonction adherer). */
export async function signalerAdhesion(a: Adhesion, demande: string | null) {
  try {
    await notifierParEmail(
      ["dg", "admin", "secretaire"],
      demande ? `Demande d'accès ${demande} — ${nomComplet(a)}` : `Nouveau membre — ${nomComplet(a)}`,
      `${nomComplet(a)} a rejoint la plateforme du CeFoPExD.\nActivité : ${a.fonction}${a.organisation ? ` (${a.organisation})` : ""}${a.motif ? `\nMotif : ${a.motif}` : ""}${
        demande ? `\n\nAccès demandé : ${demande}. Vérifiez puis attribuez le poste dans « Comptes & rôles ».` : ""}`,
      demande ? "/gestion/comptes?filtre=demandes" : "/gestion/comptes?filtre=communaute"
    );
  } catch (e) {
    console.error("Adhésion : e-mail à la Direction non envoyé", e);
  }
}
