import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { livekitConfig, salleService } from "@/lib/livekit";
import { r2Config } from "@/lib/stockage";
import { S3Client, HeadBucketCommand } from "@aws-sdk/client-s3";

export const dynamic = "force-dynamic";

/* =============================================
   ÉTAT DE LA CONFIGURATION DU SERVEUR
   Indique si chaque clé fonctionne, sans jamais afficher sa valeur.
   ============================================= */
export async function GET() {
  const etat: Record<string, string> = {};

  const admin = adminClient();
  if (!admin) etat.supabase_service_role = "absente";
  else {
    const { error } = await admin.auth.admin.listUsers({ perPage: 1 });
    etat.supabase_service_role = error ? `invalide (${error.status ?? "erreur"})` : "ok";
  }

  const resend = process.env.RESEND_API_KEY?.trim();
  if (!resend) etat.resend = "absente";
  else {
    try {
      const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${resend}` }, cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        etat.resend = "clé présente (accès limité à l'envoi : domaine non vérifiable ici)";
      } else if (!res.ok) {
        etat.resend = `invalide (${res.status})`;
      } else {
        const { data } = (await res.json()) as { data?: { name: string; status: string }[] };
        const domaine = data?.find((d) => d.name === "cefopexd.com");
        etat.resend = "ok";
        etat.resend_domaine_cefopexd = domaine ? domaine.status : "non ajouté";
      }
    } catch {
      etat.resend = "injoignable";
    }
  }

  const lk = livekitConfig();
  if (!lk) etat.livekit = "absente";
  else {
    try {
      await salleService()!.listRooms();
      etat.livekit = "ok";
    } catch (e) {
      etat.livekit = `invalide (${e instanceof Error ? e.message.slice(0, 80) : "erreur"})`;
    }
    // Forme des clés (jamais leur valeur) pour trouver l'erreur de copie
    let hote = "?";
    try { hote = new URL(lk.https).host; } catch { hote = "adresse illisible"; }
    const defauts: string[] = [];
    if (!/\.livekit\.cloud$/.test(hote)) defauts.push("l'adresse ne finit pas par .livekit.cloud");
    if (!lk.cle.startsWith("API")) defauts.push("la clé (LIVEKIT_API_KEY) ne commence pas par API : clé et secret inversés ?");
    if (/\s/.test(lk.cle) || /\s/.test(lk.secret)) defauts.push("espace ou retour à la ligne dans la clé ou le secret");
    if (lk.secret.length < 30) defauts.push("secret trop court : copie incomplète ?");
    if (lk.cle === lk.secret) defauts.push("clé et secret identiques");
    etat.livekit_adresse = hote;
    etat.livekit_forme = defauts.length ? defauts.join(" ; ") : `clé de ${lk.cle.length} caractères, secret de ${lk.secret.length} caractères : forme correcte`;
  }

  const r2 = r2Config();
  if (!r2) etat.r2 = "absente (repli sur Supabase Storage)";
  else {
    try {
      const client = new S3Client({ region: "auto", endpoint: r2.endpoint, credentials: { accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey } });
      await client.send(new HeadBucketCommand({ Bucket: r2.bucket }));
      etat.r2 = "ok";
    } catch (e) {
      etat.r2 = `invalide (${e instanceof Error ? e.name : "erreur"})`;
    }
  }

  etat.anthropic = process.env.ANTHROPIC_API_KEY?.trim() ? "présente" : "absente";
  return NextResponse.json(etat, { headers: { "Cache-Control": "no-store" } });
}
