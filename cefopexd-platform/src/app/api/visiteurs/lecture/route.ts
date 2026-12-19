import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getSession, roleActif } from "@/lib/session";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* =============================================
   LECTURE D'UNE PIÈCE D'IDENTITÉ PAR L'INTELLIGENCE ARTIFICIELLE (facultatif)
   Active seulement si ANTHROPIC_API_KEY est configurée sur le serveur (Vercel).
   Sans clé : 501, et le téléphone lit la pièce lui-même (bande MRZ + libellés).
   Réservé à l'affiche du portail (code valable) ou à un agent connecté.
   ============================================= */
const ROLES_AGENT = ["dg", "fondateur", "principal", "admin", "secretaire", "surveillant", "pedagogique"];
const TYPES = ["cni", "passeport", "permis", "electeur", "sejour", "professionnelle", "scolaire", "autre"] as const;

const Piece = z.object({
  type: z.enum(TYPES),
  numero: z.string(),
  nom: z.string(),
  prenom: z.string(),
  numero_lisible: z.boolean(),
});

const CONSIGNE = `Tu lis une pièce d'identité photographiée (recto puis verso) au portail d'un centre de formation au Togo.
Renvoie :
- type : cni (carte nationale d'identité), passeport, permis (permis de conduire), electeur (carte d'électeur), sejour (carte de séjour ou consulaire), professionnelle, scolaire (carte d'élève ou d'étudiant), autre ;
- numero : le numéro de la pièce exactement comme imprimé, sans espaces ni tirets (si une bande MRZ « <<< » est visible, prends le numéro de document de la MRZ et vérifie-le avec son chiffre de contrôle) ; chaîne vide si aucun numéro n'est lisible ;
- nom : le nom de famille en MAJUSCULES ; prenom : le ou les prénoms avec une majuscule initiale ; chaînes vides si illisibles ;
- numero_lisible : true seulement si tu es sûr de chaque caractère du numéro.
N'invente rien : en cas de doute sur un champ, laisse-le vide.`;

export async function POST(req: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return NextResponse.json({ erreur: "Lecture IA non configurée." }, { status: 501 });

  let fd: FormData;
  try { fd = await req.formData(); } catch { return NextResponse.json({ erreur: "Envoi incomplet." }, { status: 400 }); }

  // Même porte que l'enregistrement : affiche du portail valable ou agent connecté
  const { user, profil } = await getSession();
  const role = roleActif(profil);
  const agent = !!user && !!role && ROLES_AGENT.includes(role);
  let porte = agent;
  if (!porte) {
    const admin = adminClient();
    const { data } = admin ? await admin.from("visiteurs_reglages").select("code, actif").eq("id", 1).maybeSingle() : { data: null };
    porte = !!data?.actif && String(fd.get("code") ?? "") === data.code;
  }
  if (!porte) return NextResponse.json({ erreur: "Accès refusé." }, { status: 403 });

  const images: Anthropic.ImageBlockParam[] = [];
  for (const k of ["recto", "verso"]) {
    const f = fd.get(k);
    if (!(f instanceof Blob) || !f.size || f.size > 4 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(f.type)) continue;
    images.push({
      type: "image",
      source: { type: "base64", media_type: f.type as "image/jpeg" | "image/png" | "image/webp", data: Buffer.from(await f.arrayBuffer()).toString("base64") },
    });
  }
  if (!images.length) return NextResponse.json({ erreur: "Aucune image." }, { status: 400 });

  try {
    const client = new Anthropic();
    const r = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      output_config: { effort: "low", format: zodOutputFormat(Piece) },
      messages: [{ role: "user", content: [...images, { type: "text", text: CONSIGNE }] }],
    });
    if (r.stop_reason === "refusal" || !r.parsed_output) return NextResponse.json({ erreur: "Lecture impossible." }, { status: 422 });
    const p = r.parsed_output;
    return NextResponse.json({
      type: p.type,
      numero: p.numero.toUpperCase().replace(/[^A-Z0-9]/g, "") || undefined,
      nom: p.nom.trim() || undefined,
      prenom: p.prenom.trim() || undefined,
      numeroSur: p.numero_lisible && !!p.numero,
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ erreur: "Lecture IA saturée." }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ erreur: `Lecture IA indisponible (${e.status}).` }, { status: 502 });
    return NextResponse.json({ erreur: "Lecture IA indisponible." }, { status: 502 });
  }
}
