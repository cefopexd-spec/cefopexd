import { createHmac, timingSafeEqual } from "node:crypto";

/* =============================================
   CODE COURT D'UNE CAMÉRA DE SALLE (serveur uniquement)
   Le QR code ne contient plus le jeton entier (des centaines de caractères,
   illisible par l'appareil photo ordinaire d'un téléphone) mais un code court
   et signé : session (16 octets) + emplacement (1) + expiration (4) + signature (12).
   Le jeton LiveKit est fabriqué à l'ouverture du lien.
   ============================================= */
const TAILLE = 16 + 1 + 4 + 12;

const signer = (secret: string, donnees: Buffer) =>
  createHmac("sha256", `camera:${secret}`).update(donnees).digest().subarray(0, 12);

export function creerCodeCamera(secret: string, session: string, emplacement: number, dureeH: number) {
  const id = Buffer.from(session.replace(/-/g, ""), "hex");
  if (id.length !== 16) throw new Error("Session invalide.");
  const fin = Buffer.alloc(4);
  fin.writeUInt32BE(Math.floor(Date.now() / 1000) + Math.round(dureeH * 3600));
  const donnees = Buffer.concat([id, Buffer.from([emplacement]), fin]);
  return Buffer.concat([donnees, signer(secret, donnees)]).toString("base64url");
}

export function lireCodeCamera(secret: string, code: string): { session: string; emplacement: number } | { erreur: string } {
  let brut: Buffer;
  try { brut = Buffer.from(code, "base64url"); } catch { return { erreur: "Lien de caméra invalide." }; }
  if (brut.length !== TAILLE) return { erreur: "Lien de caméra invalide ou incomplet." };
  const donnees = brut.subarray(0, 21);
  const attendu = signer(secret, donnees);
  if (!timingSafeEqual(attendu, brut.subarray(21))) return { erreur: "Lien de caméra invalide." };
  if (brut.readUInt32BE(17) * 1000 < Date.now()) return { erreur: "Ce lien de caméra a expiré : l'animateur doit afficher un nouveau QR code." };
  const h = donnees.subarray(0, 16).toString("hex");
  return {
    session: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
    emplacement: donnees[16],
  };
}
