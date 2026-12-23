import { AccessToken, IngressClient, EgressClient, EncodedFileOutput, EncodedFileType, RoomServiceClient, S3Upload, TrackSource, WebhookReceiver } from "livekit-server-sdk";
import type { VideoGrant } from "livekit-server-sdk";
import { r2Config } from "@/lib/stockage";

/* =============================================
   LIVEKIT CLOUD : salles de cours, conférences et appels
   Variables : LIVEKIT_URL (wss://…livekit.cloud), LIVEKIT_API_KEY, LIVEKIT_API_SECRET
   ============================================= */
const nettoyer = (v?: string) => v?.trim().replace(/^["']|["']$/g, "") || "";

export function livekitConfig() {
  const url = nettoyer(process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL);
  const cle = nettoyer(process.env.LIVEKIT_API_KEY);
  const secret = nettoyer(process.env.LIVEKIT_API_SECRET);
  if (!url || !cle || !secret) return null;
  const wss = url.startsWith("http") ? url.replace(/^http/, "ws") : url.startsWith("ws") ? url : `wss://${url}`;
  return { wss, https: wss.replace(/^ws/, "http"), cle, secret };
}

/* Un même compte peut être connecté sur plusieurs appareils (téléphone + ordinateur) :
   identité LiveKit = <id du compte>.<appareil> ; le compte se retrouve avec compteDe() */
export const identiteAppareil = (compte: string, appareil?: string | null) => {
  const a = String(appareil ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  return a.length >= 4 ? `${compte}.${a}` : `${compte}.${crypto.randomUUID().slice(0, 6)}`;
};
export const compteDe = (identite: string) => identite.split(".")[0];

export const MESSAGE_LIVEKIT_MANQUANT =
  "CeFoPExD Visio n'est pas encore activé sur le serveur : la visioconférence ouvrira très bientôt.";

export function salleService() {
  const c = livekitConfig();
  return c ? new RoomServiceClient(c.https, c.cle, c.secret) : null;
}

export function egressService() {
  const c = livekitConfig();
  return c ? new EgressClient(c.https, c.cle, c.secret) : null;
}

export function ingressService() {
  const c = livekitConfig();
  return c ? new IngressClient(c.https, c.cle, c.secret) : null;
}

/* Caméra supplémentaire (téléphone, iPhone, caméra USB, carte HDMI, OBS Virtual Camera) :
   publie uniquement de la vidéo (et le son si demandé), ne reçoit rien */
export const MAX_CAMERAS = 8;
export async function creerJetonCamera(salle: string, emplacement: number, proprietaire: string, dureeH: number) {
  const c = livekitConfig();
  if (!c) throw new Error(MESSAGE_LIVEKIT_MANQUANT);
  const at = new AccessToken(c.cle, c.secret, {
    identity: `camera-${emplacement}`,
    name: `Caméra ${emplacement}`,
    ttl: `${dureeH}h`,
    attributes: { role: "camera", attente: "0", parole: "1", emplacement: String(emplacement), proprietaire },
  });
  at.addGrant({
    room: salle, roomJoin: true, canSubscribe: false, canPublish: true, canPublishData: false,
    // La caméra publie son état (son, zoom, batterie…) pour que l'animateur la pilote
    canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE], canUpdateOwnMetadata: true,
  });
  return { jeton: await at.toJwt(), url: c.wss };
}

/* Téléphone d'un participant utilisé comme sa caméra (identité « camera-<participant> ») */
export async function creerJetonCameraPerso(salle: string, identite: string, nom: string, dureeH: number) {
  const c = livekitConfig();
  if (!c) throw new Error(MESSAGE_LIVEKIT_MANQUANT);
  const at = new AccessToken(c.cle, c.secret, {
    identity: `camera-${identite}`,
    name: `Caméra de ${nom}`.slice(0, 80),
    ttl: `${dureeH}h`,
    attributes: { role: "camera", attente: "0", parole: "1", perso: "1", proprietaire: identite },
  });
  at.addGrant({
    room: salle, roomJoin: true, canSubscribe: false, canPublish: true, canPublishData: false,
    canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE], canUpdateOwnMetadata: true,
  });
  return { jeton: await at.toJwt(), url: c.wss };
}

export function recepteurWebhook() {
  const c = livekitConfig();
  return c ? new WebhookReceiver(c.cle, c.secret) : null;
}

/* Sources que chacun peut publier */
export const SOURCES = {
  tout: [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
  parole: [TrackSource.CAMERA, TrackSource.MICROPHONE],
};

export type RoleSalle = "animateur" | "participant" | "invite";

export async function creerJeton(opts: {
  salle: string;
  identite: string;
  nom: string;
  role: RoleSalle;
  peutParler: boolean;
  peutPartagerEcran: boolean;
  chat: boolean;
  enAttente: boolean;
  photo?: string | null;
  dureeH?: number;
}) {
  const c = livekitConfig();
  if (!c) throw new Error(MESSAGE_LIVEKIT_MANQUANT);
  const at = new AccessToken(c.cle, c.secret, {
    identity: opts.identite,
    name: opts.nom,
    ttl: `${opts.dureeH ?? 6}h`,
    metadata: JSON.stringify({ photo: opts.photo ?? null }),
    attributes: {
      role: opts.role,
      attente: opts.enAttente ? "1" : "0",
      parole: opts.peutParler ? "1" : "0",
    },
  });
  const animateur = opts.role === "animateur";
  const grant: VideoGrant = {
    room: opts.salle,
    roomJoin: true,
    roomAdmin: animateur,
    roomRecord: animateur,
    canSubscribe: !opts.enAttente,
    canPublish: !opts.enAttente && (animateur || opts.peutParler),
    canPublishData: !opts.enAttente && (animateur || opts.chat),
    canPublishSources: animateur || opts.peutPartagerEcran ? SOURCES.tout : SOURCES.parole,
    canUpdateOwnMetadata: true,
  };
  at.addGrant(grant);
  return { jeton: await at.toJwt(), url: c.wss };
}

/* Enregistrement d'une salle vers Cloudflare R2 (format MP4) */
export async function demarrerEnregistrement(salle: string, cle: string) {
  const egress = egressService();
  const r2 = r2Config();
  if (!egress) throw new Error(MESSAGE_LIVEKIT_MANQUANT);
  if (!r2) throw new Error("L'enregistrement sur le serveur n'est pas encore activé : utilisez « Plus → Enregistrer sur cet ordinateur ».");
  const sortie = new EncodedFileOutput({
    fileType: EncodedFileType.MP4,
    filepath: cle,
    output: {
      case: "s3",
      value: new S3Upload({
        accessKey: r2.accessKeyId,
        secret: r2.secretAccessKey,
        bucket: r2.bucket,
        endpoint: r2.endpoint,
        region: "auto",
        forcePathStyle: true,
      }),
    },
  });
  return egress.startRoomCompositeEgress(salle, sortie, { layout: "speaker" });
}

/* Spectateur de CeFoPExD TV : regarde un événement public diffusé, sans publier ni apparaître dans la salle */
export async function creerJetonSpectateur(salle: string) {
  const c = livekitConfig();
  if (!c) throw new Error(MESSAGE_LIVEKIT_MANQUANT);
  const at = new AccessToken(c.cle, c.secret, {
    identity: `tv-${crypto.randomUUID().slice(0, 12)}`,
    name: "Spectateur CeFoPExD TV",
    ttl: "6h",
    attributes: { role: "spectateur" },
  });
  at.addGrant({ room: salle, roomJoin: true, canSubscribe: true, canPublish: false, canPublishData: false, hidden: true, canUpdateOwnMetadata: false });
  return { jeton: await at.toJwt(), url: c.wss };
}
