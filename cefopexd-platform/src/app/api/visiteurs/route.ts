import { NextResponse, type NextRequest } from "next/server";
import { getSession, roleActif } from "@/lib/session";
import { adminClient, MESSAGE_CLE_MANQUANTE } from "@/lib/supabase/admin";
import { PIECES, type VisitePublique, type VisiteurPublic } from "@/lib/visiteurs";

export const dynamic = "force-dynamic";

/* =============================================
   PORTAIL DES VISITEURS (sans compte)
   POST multipart, champ « action » :
   - etat       : la porte est-elle ouverte (affiche valable ou agent) ? qui est ce téléphone ?
   - retrouver  : visiteur déjà venu, sur un autre téléphone (téléphone + n° de pièce)
   - nouveau    : selfie + pièce recto/verso + informations → fiche et arrivée
   - arrivee    : visiteur connu → arrivée
   - sortie     : visiteur connu → sortie
   Toutes les écritures passent par la clé de service, jamais par le navigateur.
   ============================================= */
const ROLES_AGENT = ["dg", "fondateur", "principal", "admin", "secretaire", "surveillant", "pedagogique"];
const MAX_IMAGE = 4 * 1024 * 1024;
const SELECT = "id, jeton, nom, prenom, telephone, piece_type, piece_numero, provenance, photo_cle, nb_visites, bloque";
const SELECT_VISITE = "numero, arrivee, depart, motif, personne_visitee";

type Admin = NonNullable<ReturnType<typeof adminClient>>;
type Ligne = { id: string; jeton: string; nom: string; prenom: string; telephone: string | null; piece_type: string; piece_numero: string | null; provenance: string | null; photo_cle: string | null; nb_visites: number; bloque: boolean };

const erreur = (message: string, status = 400) => NextResponse.json({ erreur: message }, { status });
const champ = (fd: FormData, k: string, max = 120) => String(fd.get(k) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const chiffres = (t: string) => t.replace(/\D/g, "");
const pieceNormale = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

async function publique(admin: Admin, v: Ligne): Promise<VisiteurPublic> {
  const [{ data: visites }, photo] = await Promise.all([
    admin.from("visites_portail").select(SELECT_VISITE).eq("visiteur_id", v.id).order("arrivee", { ascending: false }).limit(1),
    v.photo_cle ? admin.storage.from("visiteurs").createSignedUrl(v.photo_cle, 1800) : Promise.resolve({ data: null }),
  ]);
  const derniere = ((visites ?? [])[0] as VisitePublique | undefined) ?? null;
  return {
    jeton: v.jeton, nom: v.nom, prenom: v.prenom, telephone: v.telephone, piece_type: v.piece_type, piece_numero: v.piece_numero,
    provenance: v.provenance, photo: photo.data?.signedUrl ?? null, nb_visites: v.nb_visites, bloque: v.bloque,
    en_cours: derniere && !derniere.depart ? derniere : null, derniere,
  };
}

async function envoyerImage(admin: Admin, visiteur: string, nom: string, f: FormDataEntryValue | null) {
  if (!(f instanceof Blob) || !f.size) return null;
  if (f.size > MAX_IMAGE) throw new Error("Une photo est trop lourde : reprenez-la.");
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error("Format de photo non accepté.");
  const cle = `${visiteur}/${nom}-${Date.now()}.${f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg"}`;
  const { error } = await admin.storage.from("visiteurs").upload(cle, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
  if (error) throw new Error(`Photo non enregistrée : ${error.message}`);
  return cle;
}

export async function POST(req: NextRequest) {
  const admin = adminClient();
  if (!admin) return erreur(MESSAGE_CLE_MANQUANTE, 500);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return erreur("Envoi incomplet : vérifiez votre connexion et réessayez."); }
  const action = champ(fd, "action", 20);
  const jeton = champ(fd, "jeton", 80);
  const appareil = (req.headers.get("user-agent") ?? "").slice(0, 200);

  // Qui ouvre la porte : l'affiche du portail (code valable) ou un agent connecté
  const { user, profil } = await getSession();
  const role = roleActif(profil);
  const agent = !!user && !!role && ROLES_AGENT.includes(role);
  const { data: reglages } = await admin.from("visiteurs_reglages").select("code, actif").eq("id", 1).maybeSingle();
  const codeOk = !!reglages?.actif && !!reglages.code && champ(fd, "code", 40) === reglages.code;
  const porte = codeOk || agent;
  const pourAutrui = agent && fd.get("pour_autrui") === "1";

  const parJeton = async () => {
    if (!/^[a-f0-9]{40,80}$/.test(jeton)) return null;
    const { data } = await admin.from("visiteurs").select(SELECT).eq("jeton", jeton).maybeSingle();
    return (data as Ligne | null) ?? null;
  };

  try {
    if (action === "etat") {
      const v = await parJeton();
      return NextResponse.json({ porte, agent, visiteur: v ? await publique(admin, v) : null });
    }

    if (action === "sortie") {
      const v = await parJeton();
      if (!v) return erreur("Visiteur non reconnu : scannez l'affiche du portail ou présentez-vous au gardien.", 404);
      const { data: ouverte } = await admin.from("visites_portail").select("id").eq("visiteur_id", v.id).is("depart", null).maybeSingle();
      if (!ouverte) return erreur("Aucune visite en cours : votre sortie est déjà enregistrée.", 409);
      const { error } = await admin.from("visites_portail").update({
        depart: new Date().toISOString(), mode_depart: agent ? "agent" : "telephone", agent_depart: agent ? user!.id : null,
      }).eq("id", ouverte.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, visiteur: await publique(admin, v) });
    }

    if (!porte) {
      return erreur(reglages && !reglages.actif
        ? "L'enregistrement des visiteurs est momentanément fermé : présentez-vous au gardien."
        : "Cette affiche n'est plus valable : scannez le QR code affiché au portail du centre.", 403);
    }

    const arrivee = async (v: Ligne) => {
      if (v.bloque) throw new Error("Votre entrée doit être confirmée par l'accueil : présentez-vous au gardien.");
      const { data: ouverte } = await admin.from("visites_portail").select("id").eq("visiteur_id", v.id).is("depart", null).maybeSingle();
      if (!ouverte) {
        const { error } = await admin.from("visites_portail").insert({
          visiteur_id: v.id, motif: champ(fd, "motif", 160) || null, personne_visitee: champ(fd, "personne", 120) || null,
          mode_arrivee: pourAutrui || agent ? "agent" : "telephone", agent_arrivee: agent ? user!.id : null, appareil,
        });
        if (error) throw new Error(error.message.includes("visites_portail_une_en_cours") ? "Votre arrivée est déjà enregistrée." : error.message);
      }
      return publique(admin, (await admin.from("visiteurs").select(SELECT).eq("id", v.id).single()).data as Ligne);
    };

    if (action === "retrouver") {
      const tel = chiffres(champ(fd, "telephone", 30));
      const piece = pieceNormale(champ(fd, "piece_numero", 40));
      if (tel.length < 8 || piece.length < 4) return erreur("Indiquez votre numéro de téléphone et le numéro de votre pièce.");
      const { data } = await admin.from("visiteurs").select(SELECT).like("telephone", `%${tel.slice(-8)}`).eq("piece_numero", piece).limit(1);
      const v = ((data ?? [])[0] as Ligne | undefined) ?? null;
      if (!v) return erreur("Aucun visiteur trouvé avec ces informations : faites l'enregistrement complet (nouveau visiteur).", 404);
      return NextResponse.json({ visiteur: await publique(admin, v) });
    }

    if (action === "arrivee") {
      const v = await parJeton();
      if (!v) return erreur("Visiteur non reconnu : faites l'enregistrement complet.", 404);
      return NextResponse.json({ ok: true, visiteur: await arrivee(v) });
    }

    if (action === "nouveau") {
      const nom = champ(fd, "nom", 80).toUpperCase();
      const prenom = champ(fd, "prenom", 80);
      const telephone = champ(fd, "telephone", 30);
      const piece_type = PIECES.some((p) => p.v === champ(fd, "piece_type", 20)) ? champ(fd, "piece_type", 20) : "autre";
      const piece_numero = pieceNormale(champ(fd, "piece_numero", 40));
      if (nom.length < 2 || !prenom) return erreur("Indiquez votre nom et votre prénom.");
      if (chiffres(telephone).length < 8) return erreur("Indiquez un numéro de téléphone valable.");
      if (piece_numero.length < 4) return erreur("Indiquez le numéro de votre pièce d'identité.");
      if (!(fd.get("photo") instanceof Blob) || !(fd.get("recto") instanceof Blob) || !(fd.get("verso") instanceof Blob)) {
        return erreur("Il manque une photo : selfie, recto et verso de la pièce sont obligatoires.");
      }
      // Garde-fou contre les envois en masse
      const { count } = await admin.from("visiteurs").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 10 * 60000).toISOString());
      if ((count ?? 0) > 80) return erreur("Trop d'enregistrements en peu de temps : présentez-vous au gardien.", 429);

      // Déjà connu avec cette pièce : on met sa fiche à jour au lieu d'en créer une seconde
      const { data: existant } = await admin.from("visiteurs").select(SELECT).eq("piece_numero", piece_numero).eq("piece_type", piece_type).limit(1);
      let v = ((existant ?? [])[0] as Ligne | undefined) ?? null;
      const infos = { nom, prenom, telephone, piece_type, piece_numero, provenance: champ(fd, "provenance", 120) || null };
      if (!v) {
        const { data, error } = await admin.from("visiteurs").insert(infos).select(SELECT).single();
        if (error) throw new Error(error.message);
        v = data as Ligne;
      }
      const [photo_cle, recto_cle, verso_cle] = await Promise.all([
        envoyerImage(admin, v.id, "selfie", fd.get("photo")),
        envoyerImage(admin, v.id, "recto", fd.get("recto")),
        envoyerImage(admin, v.id, "verso", fd.get("verso")),
      ]);
      await admin.from("visiteurs").update({ ...infos, photo_cle, recto_cle, verso_cle }).eq("id", v.id);
      v = { ...v, ...infos, photo_cle };
      return NextResponse.json({ ok: true, visiteur: await arrivee(v) });
    }

    return erreur("Action inconnue.");
  } catch (e) {
    return erreur(e instanceof Error ? e.message : "Enregistrement impossible.", 400);
  }
}
