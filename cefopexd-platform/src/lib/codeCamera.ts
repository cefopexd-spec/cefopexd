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

/* Caméra personnelle d'un participant (son téléphone) : l'identité du participant est dans le code
   session (16) + 0xFF + expiration (4) + identité (1 à 80) + signature (12) */
export function creerCodeCameraPerso(secret: string, session: string, identite: string, dureeH: number) {
  const id = Buffer.from(session.replace(/-/g, ""), "hex");
  const ident = Buffer.from(identite, "utf8");
  if (id.length !== 16 || ident.length < 1 || ident.length > 80) throw new Error("Participant invalide.");
  const fin = Buffer.alloc(4);
  fin.writeUInt32BE(Math.floor(Date.now() / 1000) + Math.round(dureeH * 3600));
  const donnees = Buffer.concat([id, Buffer.from([0xff]), fin, ident]);
  return Buffer.concat([donnees, signer(secret, donnees)]).toString("base64url");
}

export function lireCodeCamera(secret: string, code: string): { session: string; emplacement: number; identite?: string } | { erreur: string } {
  let brut: Buffer;
  try { brut = Buffer.from(code, "base64url"); } catch { return { erreur: "Lien de caméra invalide." }; }
  if (brut.length > TAILLE && brut.length <= TAILLE + 80 && brut[16] === 0xff) {
    const donnees = brut.subarray(0, brut.length - 12);
    const sig = brut.subarray(brut.length - 12);
    if (!timingSafeEqual(signer(secret, donnees), sig)) return { erreur: "Lien de caméra invalide." };
    if (brut.readUInt32BE(17) * 1000 < Date.now()) return { erreur: "Ce lien de caméra a expiré : affichez un nouveau QR code dans la salle." };
    const h = donnees.subarray(0, 16).toString("hex");
    return {
      session: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
      emplacement: 0,
      identite: donnees.subarray(21).toString("utf8"),
    };
  }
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
