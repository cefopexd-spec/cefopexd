import { NextResponse, type NextRequest } from "next/server";
import { recepteurWebhook } from "@/lib/livekit";
import { adminClient } from "@/lib/supabase/admin";
import { estRepetee, occurrence } from "@/lib/recurrence";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* =============================================
   ÉVÉNEMENTS LIVEKIT (à déclarer dans LiveKit Cloud → Settings → Webhooks)
   URL : https://<votre-domaine>/api/livekit/webhook
   Tient à jour : statut des sessions, présences dans les salles, appels, enregistrements.
   ============================================= */
export async function POST(req: NextRequest) {
  const recepteur = recepteurWebhook();
  const admin = adminClient();
  if (!recepteur || !admin) return NextResponse.json({ ignore: "configuration incomplète" });

  let evt;
  try {
    evt = await recepteur.receive(await req.text(), req.headers.get("authorization") ?? undefined);
  } catch {
    return NextResponse.json({ erreur: "Signature invalide." }, { status: 401 });
  }
  const salle = evt.room?.name ?? evt.egressInfo?.roomName ?? "";
  const maintenant = new Date().toISOString();

  /* ---------- Appels des discussions ---------- */
  if (salle.startsWith("appel-")) {
    if (evt.event === "room_finished") {
      const { data: a } = await admin.from("appels").select("id, statut").eq("salle", salle).maybeSingle();
      if (a && ["sonnerie", "en_cours"].includes(a.statut)) {
        await admin.from("appels").update({ statut: a.statut === "sonnerie" ? "manque" : "termine" }).eq("id", a.id);
      }
    }
    return NextResponse.json({ ok: true });
  }

  /* ---------- Sessions de la classe virtuelle ---------- */
  const { data: s } = await admin.from("sessions_live").select("id, debut, duree_min, statut, debut_reel, jours_semaine, repetition_fin").eq("salle", salle).maybeSingle();
  if (!s) return NextResponse.json({ ok: true });

  switch (evt.event) {
    case "room_started":
      if (s.statut !== "annulee") await admin.from("sessions_live").update({ statut: "en_direct", debut_reel: s.debut_reel ?? maintenant }).eq("id", s.id);
      break;
    case "room_finished": {
      const moitie = new Date(s.debut).getTime() + (s.duree_min * 60 * 1000) / 2;
      if (s.statut === "en_direct") {
        // Lien répété : la réunion reste programmée pour les séances suivantes
        const suite = estRepetee(s) && !!occurrence(s, Date.now() + 60 * 1000);
        await admin.from("sessions_live").update({ statut: suite || Date.now() < moitie ? "programmee" : "terminee", fin_reel: maintenant, ...(suite ? { debut_reel: null } : {}) }).eq("id", s.id);
      }
      await admin.from("session_presences").update({ sortie: maintenant }).eq("session_id", s.id).is("sortie", null);
      break;
    }
    case "participant_joined": {
      const p = evt.participant;
      if (p && !p.identity.startsWith("EG_")) {
        await admin.from("session_presences").insert({
          session_id: s.id, identite: p.identity, nom: p.name, profil_id: UUID.test(p.identity.split(".")[0]) ? p.identity.split(".")[0] : null,
        });
      }
      break;
    }
    case "participant_left": {
      const p = evt.participant;
      if (p) await admin.from("session_presences").update({ sortie: maintenant }).eq("session_id", s.id).eq("identite", p.identity).is("sortie", null);
      break;
    }
    case "egress_ended": {
      const e = evt.egressInfo;
      if (e) {
        const f = e.fileResults?.[0];
        await admin.from("session_enregistrements").update({
          statut: e.error ? "echec" : "termine",
          taille: f ? Number(f.size) : null,
          duree_s: f ? Math.round(Number(f.duration) / 1e9) : null,
          fin: maintenant,
        }).eq("egress_id", e.egressId);
      }
      break;
    }
  }
  return NextResponse.json({ ok: true });
}
