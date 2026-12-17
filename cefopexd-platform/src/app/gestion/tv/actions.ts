"use server";

import { revalidatePath } from "next/cache";
import { assertGestion } from "@/lib/session";
import type { Composition, MusiqueVideo, Scene } from "@/lib/tv";

type Etat = { erreur?: string; ok?: string; id?: string };
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/* Direction et administrateur publient ; webmaster et secrétariat produisent, puis soumettent à la validation */
const PUBLIEURS = ["dg", "admin"];
const CONTRIBUTEURS = ["dg", "admin", "webmaster", "secretaire"] as const;
const rafraichir = () => { revalidatePath("/gestion/tv"); revalidatePath("/tv"); };
const garde = async () => {
  const s = await assertGestion("tv", [...CONTRIBUTEURS]);
  return { ...s, publieur: PUBLIEURS.includes(s.role) };
};
const gardePublieur = async () => {
  const s = await garde();
  if (!s.publieur) throw new Error("Action réservée à la Direction et à l'administrateur.");
  return s;
};
const erreurDe = (e: unknown) => ({ erreur: e instanceof Error ? e.message : "Action impossible." });

/* Publier, masquer, supprimer, changer l'étiquette ou l'ordre d'un contenu */
export async function majContenu(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase, publieur } = await garde();
    const id = t(fd, "id");
    const action = t(fd, "action");
    if (!id) return { erreur: "Contenu introuvable." };
    if (action === "supprimer") {
      const { data, error } = await supabase.from("tv_contenus").delete().eq("id", id).select("id");
      if (error) return { erreur: error.message };
      if (!data?.length) return { erreur: "Vous ne pouvez retirer que vos propres vidéos non publiées." };
      rafraichir();
      return { ok: "Contenu supprimé." };
    }
    if (action === "soumettre") {
      const { data, error } = await supabase.from("tv_contenus").update({ statut: "en_attente" }).eq("id", id).select("id");
      if (error) return { erreur: error.message };
      if (!data?.length) return { erreur: "Vous ne pouvez soumettre que vos propres vidéos." };
      rafraichir();
      return { ok: "Envoyé à la Direction pour validation." };
    }
    if (!publieur) return { erreur: "La publication est réservée à la Direction et à l'administrateur : soumettez la vidéo à leur validation." };
    const etiquette = t(fd, "etiquette");
    const maj =
      action === "publier" ? { statut: "publie" }
      : action === "masquer" ? { statut: "masque" }
      : action === "reglages" ? {
          etiquette: ["une", "actualite", "nouveau"].includes(etiquette) ? etiquette : null,
          ordre: Math.max(-999, Math.min(999, Number(t(fd, "ordre")) || 0)),
          categorie: ["centre", "filiere", "etudiant", "evenement", "pub"].includes(t(fd, "categorie")) ? t(fd, "categorie") : "centre",
        }
      : null;
    if (!maj) return { erreur: "Action inconnue." };
    const { error } = await supabase.from("tv_contenus").update(maj).eq("id", id);
    if (error) return { erreur: error.message };
    rafraichir();
    return { ok: action === "publier" ? "Publié sur CeFoPExD TV." : action === "masquer" ? "Contenu masqué." : "Réglages enregistrés." };
  } catch (e) { return erreurDe(e); }
}

/* Enregistrement d'une production du studio (composition ou vidéo importée) */
export async function enregistrerProduction(p: {
  id?: string; titre: string; description?: string; categorie: string; etiquette?: string | null; publier: boolean;
  type: "composition" | "video" | "image"; scenes?: Scene[]; habillage?: Omit<Composition, "scenes">;
  fichier?: { cle: string; stockage: string; nom: string; mime: string } | null; url_publique?: string | null; duree_s?: number | null;
}): Promise<Etat> {
  try {
    const { supabase, user, profil, publieur } = await garde();
    const titre = (p.titre ?? "").trim();
    if (titre.length < 2) return { erreur: "Donnez un titre à la vidéo." };
    const scenes = (p.scenes ?? []).slice(0, 40).map((s) => ({
      image: s.image || null, video: s.video || null,
      titre: String(s.titre ?? "").slice(0, 160), texte: s.texte ? String(s.texte).slice(0, 400) : null,
      duree: Math.max(2, Math.min(120, Number(s.duree) || 6)), couleur: s.couleur || "#0B22D6",
      animation: ["zoom", "glisse", "fixe"].includes(String(s.animation)) ? s.animation : "zoom",
      icone: s.icone ? String(s.icone).slice(0, 8) : null,
    }));
    const h = p.habillage ?? {};
    const court = (v: unknown, n = 120) => (v ? String(v).trim().slice(0, n) : undefined);
    const m = h.musique;
    const musique: MusiqueVideo = !m || m.type === "aucune" ? { type: "aucune" }
      : m.type === "fichier" && /^(\/|https:\/\/)/.test(String(m.url)) ? { type: "fichier", url: String(m.url).slice(0, 1000), nom: court(m.nom, 160) ?? "Son", volume: Math.max(0, Math.min(100, Number(m.volume) || 50)) }
      : { type: "auto", style: m.type === "auto" && ["dynamique", "inspirant", "calme", "festif"].includes(m.style) ? m.style : "dynamique", volume: Math.max(0, Math.min(100, Number((m as { volume?: number }).volume) || 45)) };
    const habillage = {
      modele: h.modele && ["classique", "centre", "journal", "partage", "affiche"].includes(h.modele) ? h.modele : "classique",
      theme: h.theme && ["cefopexd", "nuit", "clair", "festif", "elegant"].includes(h.theme) ? h.theme : "cefopexd",
      musique,
      contacts: h.contacts ? {
        bandeau: !!h.contacts.bandeau, finale: !!h.contacts.finale,
        telephone: court(h.contacts.telephone, 40), whatsapp: court(h.contacts.whatsapp, 40), email: court(h.contacts.email, 80),
        site: court(h.contacts.site, 80), adresse: court(h.contacts.adresse, 120),
      } : undefined,
      defilant: court(h.defilant, 300) ?? null,
    };
    if (p.type === "composition" && !scenes.length) return { erreur: "Ajoutez au moins une scène." };
    if (p.type !== "composition" && !p.fichier && !p.url_publique) return { erreur: "Importez une vidéo ou une image." };
    const champs = {
      titre: titre.slice(0, 160),
      description: p.description?.trim().slice(0, 2000) || null,
      type: p.type,
      categorie: ["centre", "filiere", "etudiant", "evenement", "pub"].includes(p.categorie) ? p.categorie : "centre",
      etiquette: p.etiquette && ["une", "actualite", "nouveau"].includes(p.etiquette) ? p.etiquette : null,
      composition: p.type === "composition" ? { scenes, ...habillage } : null,
      miniature: p.type === "composition" ? scenes.find((s) => s.image)?.image ?? null : p.type === "image" ? p.url_publique ?? null : null,
      duree_s: p.type === "composition" ? scenes.reduce((s, x) => s + x.duree, 0) + (habillage.contacts?.finale ? 7 : 0) : p.duree_s ?? null,
      statut: p.publier ? (publieur ? "publie" : "en_attente") : "brouillon",
      ...(p.fichier ? { fichier_cle: p.fichier.cle, fichier_stockage: p.fichier.stockage, fichier_nom: p.fichier.nom, fichier_mime: p.fichier.mime } : {}),
      ...(p.url_publique !== undefined ? { url_publique: p.url_publique } : {}),
    };
    const nom = [profil.prenom, profil.nom].filter(Boolean).join(" ") || profil.pseudo;
    const { data, error } = p.id
      ? await supabase.from("tv_contenus").update(champs).eq("id", p.id).select("id").single()
      : await supabase.from("tv_contenus").insert({ ...champs, auteur_id: user!.id, auteur_nom: p.categorie === "etudiant" ? null : nom }).select("id").single();
    if (error || !data) return { erreur: error?.code === "PGRST116" ? "Vous ne pouvez modifier que vos propres vidéos non publiées." : error?.message ?? "Enregistrement impossible." };
    rafraichir();
    return { ok: !p.publier ? "Brouillon enregistré." : publieur ? "Publié sur CeFoPExD TV." : "Envoyé à la Direction : la vidéo sera publiée après validation.", id: data.id };
  } catch (e) { return erreurDe(e); }
}

/* Bandeau de messages défilants */
export async function majBandeau(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await gardePublieur();
    const id = t(fd, "id");
    const action = t(fd, "action");
    if (action === "supprimer") {
      const { error } = await supabase.from("tv_bandeau").delete().eq("id", id);
      if (error) return { erreur: error.message };
      rafraichir();
      return { ok: "Message supprimé." };
    }
    if (action === "basculer") {
      const { error } = await supabase.from("tv_bandeau").update({ actif: t(fd, "actif") === "1" }).eq("id", id);
      if (error) return { erreur: error.message };
      rafraichir();
      return { ok: "Message mis à jour." };
    }
    const texte = t(fd, "texte");
    if (texte.length < 2) return { erreur: "Écrivez le message à faire défiler." };
    const lien = t(fd, "lien");
    const ligne = {
      texte: texte.slice(0, 300),
      position: t(fd, "position") === "haut" ? "haut" : "bas",
      lien: lien && (lien.startsWith("/") || /^https?:\/\//.test(lien)) ? lien.slice(0, 300) : null,
      ordre: Number(t(fd, "ordre")) || 0,
      fin: t(fd, "fin") ? new Date(t(fd, "fin")).toISOString() : null,
      actif: true,
    };
    const { error } = id ? await supabase.from("tv_bandeau").update(ligne).eq("id", id) : await supabase.from("tv_bandeau").insert(ligne);
    if (error) return { erreur: error.message };
    rafraichir();
    return { ok: "Message ajouté au bandeau." };
  } catch (e) { return erreurDe(e); }
}

/* Diffuser (ou non) un événement public en direct sur CeFoPExD TV */
export async function basculerDiffusion(_: Etat, fd: FormData): Promise<Etat> {
  try {
    const { supabase } = await gardePublieur();
    const id = t(fd, "id");
    const diffuser = t(fd, "diffuser") === "1";
    const { data: s } = await supabase.from("sessions_live").select("acces").eq("id", id).maybeSingle();
    if (!s) return { erreur: "Session introuvable." };
    if (diffuser && s.acces !== "public") return { erreur: "Seul un événement au lien public peut être diffusé sur CeFoPExD TV." };
    const { error } = await supabase.from("sessions_live").update({ diffuser_tv: diffuser }).eq("id", id);
    if (error) return { erreur: error.message };
    rafraichir();
    return { ok: diffuser ? "L'événement sera diffusé en direct sur CeFoPExD TV." : "Diffusion retirée." };
  } catch (e) { return erreurDe(e); }
}
