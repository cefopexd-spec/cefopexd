import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/* =============================================
   STOCKAGE DES FICHIERS PARTAGÉS (pièces jointes, supports de cours, enregistrements)
   Cloudflare R2 si configuré (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET),
   sinon le stockage privé Supabase (seau « messagerie », 50 Mo par fichier).
   ============================================= */
const nettoyer = (v?: string) => v?.trim().replace(/^["']|["']$/g, "") || "";

export function r2Config() {
  const accountId = nettoyer(process.env.R2_ACCOUNT_ID);
  const accessKeyId = nettoyer(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = nettoyer(process.env.R2_SECRET_ACCESS_KEY);
  const bucket = nettoyer(process.env.R2_BUCKET);
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  const endpoint = nettoyer(process.env.R2_ENDPOINT) || `https://${accountId}.r2.cloudflarestorage.com`;
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint };
}

let client: S3Client | null = null;
function r2() {
  const c = r2Config();
  if (!c) return null;
  client ??= new S3Client({
    region: "auto",
    endpoint: c.endpoint,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    forcePathStyle: true,
  });
  return { client, bucket: c.bucket };
}

export const LIMITE_R2 = 500 * 1024 * 1024;       // 500 Mo par fichier
export const LIMITE_SUPABASE = 50 * 1024 * 1024;  // 50 Mo par fichier

/* Nom de fichier sûr pour la clé de stockage */
export const nomSur = (nom: string) =>
  nom.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-90) || "fichier";

/* Lien d'envoi direct depuis le navigateur vers R2 (valable 15 min) */
export async function lienEnvoiR2(cle: string, type: string) {
  const s = r2();
  if (!s) return null;
  return getSignedUrl(s.client, new PutObjectCommand({ Bucket: s.bucket, Key: cle, ContentType: type }), { expiresIn: 900 });
}

/* Lien de lecture temporaire (1 h) */
export async function lienLectureR2(cle: string, nom?: string, telecharger = false) {
  const s = r2();
  if (!s) return null;
  const dispo = nom ? `${telecharger ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(nom)}` : undefined;
  return getSignedUrl(s.client, new GetObjectCommand({ Bucket: s.bucket, Key: cle, ResponseContentDisposition: dispo }), { expiresIn: 3600 });
}
