"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Check, CheckCheck, CornerUpLeft, Copy, Download, FileText, Info, Loader2, Mic, Paperclip, Pencil,
  Phone, PhoneMissed, Radio, Send, Smile, Square, Trash2, Video, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { envoyerFichier, lienFichier, tailleFichier, type FichierPartage } from "@/lib/envoi-fichier";
import { lancerDirect } from "@/app/classe/actions";
import { lancerAppel } from "./actions";
import { Avatar } from "./ListeConversations";
import { useEnLigne } from "./Presence";

/* =============================================
   DISCUSSION EN DIRECT (façon WhatsApp)
   Texte, photos, vidéos, documents, notes vocales, réponses, réactions,
   modification et suppression, accusés de lecture, « écrit… », appels, directs.
   ============================================= */
export type Message = {
  id: string; auteur_id: string; contenu: string; created_at: string; type: string;
  fichier: (FichierPartage & { appel?: string }) | null; reponse_a: string | null; modifie_le: string | null;
  supprime: boolean; reactions: Record<string, string[]>; lien: string | null;
  envoi?: boolean; progres?: number;
};
type Auteur = { nom: string; photo: string | null };
import { COLONNES_MESSAGE } from "./colonnes";

const EMOJIS_RAPIDES = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const EMOJIS = ["😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤔", "😅", "😢", "😭", "😡", "👍", "👎", "👏", "🙏", "💪", "🎉", "🔥", "❤️", "💯", "✅", "📚", "🎓", "✍️", "📌", "⏰", "🇹🇬"];
const heure = (d: string) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const jour = (d: string) => {
  const date = new Date(d);
  const auj = new Date();
  if (date.toDateString() === auj.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === new Date(auj.getTime() - 86400000).toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
};
const typeDe = (mime: string) => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "fichier");
const duree = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");

/* Liens cliquables dans le texte */
function Texte({ texte }: { texte: string }) {
  const parts = texte.split(/(https?:\/\/[^\s]+)/g);
  return <p>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer">{p}</a> : p))}</p>;
}

export default function Chat({
  conversationId, moi, titre, sousTitre, initiaux, auteurs, groupe, lus: lusInitiaux, peutEcrire, estAdmin, autreId, onInfos,
}: {
  conversationId: string;
  moi: string;
  titre: string;
  sousTitre: string;
  initiaux: Message[];
  auteurs: Record<string, Auteur>;
  groupe: boolean;
  lus: Record<string, string>;
  peutEcrire: boolean;
  estAdmin: boolean;
  autreId?: string;
  onInfos?: () => void;
}) {
  const router = useRouter();
  const enLigne = useEnLigne();
  const [messages, setMessages] = useState<Message[]>(initiaux);
  const [lus, setLus] = useState<Record<string, string>>(lusInitiaux);
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState("");
  const [reponse, setReponse] = useState<Message | null>(null);
  const [edition, setEdition] = useState<Message | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [emojis, setEmojis] = useState(false);
  const [ecrivent, setEcrivent] = useState<Record<string, number>>({});
  const [enregistre, setEnregistre] = useState<{ debut: number } | null>(null);
  const [tempsVocal, setTempsVocal] = useState(0);
  const [appel, setAppel] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const fichierInput = useRef<HTMLInputElement>(null);
  const zone = useRef<HTMLTextAreaElement>(null);
  const supabaseRef = useRef(createClient());
  const canalRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const derniereFrappe = useRef(0);
  const enregistreur = useRef<MediaRecorder | null>(null);
  const morceaux = useRef<Blob[]>([]);
  const annulerVocal = useRef(false);
  const parId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const marquerLu = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    supabaseRef.current.from("conversation_membres").update({ dernier_lu_at: new Date().toISOString() })
      .eq("conversation_id", conversationId).eq("profil_id", moi).then(() => {});
  }, [conversationId, moi]);

  /* Temps réel : messages, modifications, lectures, « écrit… » */
  useEffect(() => {
    const supabase = supabaseRef.current;
    marquerLu();
    const canal = supabase
      .channel(`conversation-${conversationId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        const m = payload.new as Message;
        setMessages((liste) => (liste.some((x) => x.id === m.id) ? liste : [...liste, m]));
        setEcrivent((e) => {
          const copie = { ...e };
          delete copie[m.auteur_id];
          return copie;
        });
        if (m.auteur_id !== moi) marquerLu();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        const m = payload.new as Message;
        setMessages((liste) => liste.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_membres", filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        const l = payload.new as { profil_id: string; dernier_lu_at: string };
        setLus((x) => ({ ...x, [l.profil_id]: l.dernier_lu_at }));
      })
      .on("broadcast", { event: "frappe" }, ({ payload }) => {
        const p = payload as { id: string };
        if (p.id !== moi) setEcrivent((e) => ({ ...e, [p.id]: Date.now() }));
      })
      .subscribe();
    canalRef.current = canal;
    const visible = () => marquerLu();
    document.addEventListener("visibilitychange", visible);
    const nettoyage = window.setInterval(() => setEcrivent((e) => Object.fromEntries(Object.entries(e).filter(([, t]) => Date.now() - t < 4000))), 1500);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(nettoyage);
      supabase.removeChannel(canal);
    };
  }, [conversationId, moi, marquerLu]);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  useEffect(() => {
    if (!enregistre) return;
    const t = window.setInterval(() => setTempsVocal(Math.floor((Date.now() - enregistre.debut) / 1000)), 250);
    return () => window.clearInterval(t);
  }, [enregistre]);

  const signalerFrappe = () => {
    if (Date.now() - derniereFrappe.current < 2000) return;
    derniereFrappe.current = Date.now();
    canalRef.current?.send({ type: "broadcast", event: "frappe", payload: { id: moi } });
  };

  /* Envoi d'un message (texte, ou pièce jointe déjà déposée) */
  const inserer = async (champs: Partial<Message>, provisoireId?: string) => {
    const { data, error } = await supabaseRef.current
      .from("chat_messages")
      .insert({ conversation_id: conversationId, auteur_id: moi, contenu: champs.contenu ?? "", type: champs.type ?? "texte", fichier: champs.fichier ?? null, reponse_a: champs.reponse_a ?? null })
      .select(COLONNES_MESSAGE)
      .single();
    setMessages((liste) => {
      const sans = provisoireId ? liste.filter((m) => m.id !== provisoireId) : liste;
      if (error || !data) return sans;
      return sans.some((m) => m.id === data.id) ? sans : [...sans, data as Message];
    });
    if (error) setErreur("Message non envoyé. Vérifiez votre connexion et réessayez.");
    return !error;
  };

  const provisoire = (champs: Partial<Message>): Message => ({
    id: `tmp-${Date.now()}-${Math.random()}`, auteur_id: moi, contenu: "", created_at: new Date().toISOString(), type: "texte",
    fichier: null, reponse_a: reponse?.id ?? null, modifie_le: null, supprime: false, reactions: {}, lien: null, envoi: true, ...champs,
  });

  const envoyer = async (e?: FormEvent) => {
    e?.preventDefault();
    const contenu = texte.trim();
    if (!contenu) return;
    setTexte("");
    setErreur("");
    setEmojis(false);
    if (edition) {
      const { error } = await supabaseRef.current.from("chat_messages").update({ contenu }).eq("id", edition.id);
      if (error) setErreur("Modification impossible.");
      setEdition(null);
      return;
    }
    const tmp = provisoire({ contenu });
    setMessages((l) => [...l, tmp]);
    const r = reponse?.id ?? null;
    setReponse(null);
    if (!(await inserer({ contenu, reponse_a: r }, tmp.id))) setTexte(contenu);
  };

  const envoyerFichiers = async (liste: FileList | Blob[] | null, extra: Partial<FichierPartage> = {}, nomForce?: string) => {
    if (!liste || !liste.length) return;
    setErreur("");
    for (const f of Array.from(liste)) {
      const legende = Array.from(liste).length === 1 ? texte.trim() : "";
      const tmp = provisoire({ type: typeDe(f.type || "application/octet-stream"), contenu: legende, progres: 0,
        fichier: { cle: "", stockage: "r2", nom: nomForce ?? (f as File).name ?? "fichier", taille: f.size, mime: f.type, ...extra } });
      setMessages((l) => [...l, tmp]);
      try {
        const depose = await envoyerFichier(f, "conversation", conversationId, (p) => setMessages((l) => l.map((m) => (m.id === tmp.id ? { ...m, progres: p } : m))), nomForce);
        if (legende) setTexte("");
        await inserer({ type: typeDe(depose.mime), contenu: legende, fichier: { ...depose, ...extra }, reponse_a: reponse?.id ?? null }, tmp.id);
      } catch (e) {
        setMessages((l) => l.filter((m) => m.id !== tmp.id));
        setErreur(e instanceof Error ? e.message : "Envoi du fichier impossible.");
      }
    }
    setReponse(null);
    if (fichierInput.current) fichierInput.current.value = "";
  };

  /* Notes vocales */
  const demarrerVocal = async () => {
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
      const rec = new MediaRecorder(flux, mime ? { mimeType: mime } : undefined);
      morceaux.current = [];
      annulerVocal.current = false;
      rec.ondataavailable = (e) => e.data.size && morceaux.current.push(e.data);
      rec.onstop = async () => {
        flux.getTracks().forEach((t) => t.stop());
        const secondes = Math.round((Date.now() - (enregistreDebut.current ?? Date.now())) / 1000);
        setEnregistre(null);
        if (annulerVocal.current || secondes < 1) return;
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(morceaux.current, { type });
        await envoyerFichiers([blob], { duree: secondes }, `note-vocale-${Date.now()}.${type.includes("mp4") ? "m4a" : "webm"}`);
      };
      enregistreur.current = rec;
      enregistreDebut.current = Date.now();
      rec.start();
      setTempsVocal(0);
      setEnregistre({ debut: Date.now() });
    } catch {
      setErreur("Autorisez le micro pour enregistrer une note vocale.");
    }
  };
  const enregistreDebut = useRef<number | null>(null);
  const arreterVocal = (annuler = false) => {
    annulerVocal.current = annuler;
    enregistreur.current?.stop();
  };

  /* Actions sur un message */
  const reagir = async (m: Message, emoji: string) => {
    setMenu(null);
    const { data } = await supabaseRef.current.rpc("reagir", { p_message: m.id, p_emoji: emoji });
    if (data) setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, reactions: data as Record<string, string[]> } : x)));
  };
  const supprimer = async (m: Message) => {
    setMenu(null);
    if (!window.confirm("Supprimer ce message pour tout le monde ?")) return;
    const { error } = await supabaseRef.current.from("chat_messages").update({ supprime: true }).eq("id", m.id);
    if (error) setErreur("Suppression impossible.");
  };
  const modifier = (m: Message) => {
    setMenu(null);
    setEdition(m);
    setReponse(null);
    setTexte(m.contenu);
    zone.current?.focus();
  };

  /* Appels et directs */
  const appeler = async (type: "audio" | "video") => {
    setAppel(true);
    const r = await lancerAppel(conversationId, type);
    setAppel(false);
    if (r.id) router.push(`/messagerie/appel/${r.id}?type=${type}`);
    else setErreur(r.erreur ?? "Appel impossible.");
  };
  const direct = async () => {
    if (!window.confirm("Lancer un direct vidéo pour tout le groupe ?")) return;
    const r = await lancerDirect(conversationId, titre);
    if (r.id) router.push(`/classe/${r.id}/salle`);
    else setErreur(r.erreur ?? "Direct impossible.");
  };

  const autresIds = Object.keys(lus).filter((id) => id !== moi);
  const estLu = (m: Message) => autresIds.length > 0 && autresIds.every((id) => (lus[id] ?? "") >= m.created_at);
  const qui = Object.keys(ecrivent).map((id) => auteurs[id]?.nom.split(" ")[0] ?? "Quelqu'un");
  const statut = qui.length
    ? `${qui.join(", ")} ${qui.length > 1 ? "écrivent" : "écrit"}…`
    : !groupe && autreId && enLigne.has(autreId) ? "En ligne" : sousTitre;

  let dernierJour = "";
  return (
    <section className="chat-thread" onClick={() => menu && setMenu(null)}>
      <header className="chat-thread-head">
        <Link href="/messagerie" className="chat-thread-back" aria-label="Toutes les discussions"><ArrowLeft size={18} /></Link>
        <button type="button" className="chat-thread-who" onClick={onInfos}>
          {groupe ? <span className="chat-avatar chat-avatar-ico">{titre.charAt(0).toUpperCase()}</span> : <Avatar p={{ photo: auteurs[autreId ?? ""]?.photo ?? null, prenom: titre, pseudo: titre }} />}
          <span><strong>{titre}</strong><small className={qui.length ? "is-typing" : ""}>{statut}</small></span>
        </button>
        <div className="chat-thread-actions">
          <button type="button" onClick={() => appeler("audio")} disabled={appel} aria-label="Appel vocal" title="Appel vocal"><Phone size={19} /></button>
          <button type="button" onClick={() => appeler("video")} disabled={appel} aria-label="Appel vidéo" title="Appel vidéo"><Video size={20} /></button>
          {groupe && (estAdmin || peutEcrire) && <button type="button" onClick={direct} aria-label="Lancer un direct" title="Lancer un direct"><Radio size={19} /></button>}
          <button type="button" onClick={onInfos} aria-label="Informations" title="Informations"><Info size={19} /></button>
        </div>
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 && <p className="chat-hint">Aucun message. Écrivez le premier !</p>}
        {messages.map((m, i) => {
          const j = jour(m.created_at);
          const separateur = j !== dernierJour;
          dernierJour = j;
          if (m.type === "systeme") {
            return <div key={m.id}>{separateur && <div className="chat-day"><span>{j}</span></div>}<div className="chat-system">{m.contenu}</div></div>;
          }
          if (m.type === "appel") {
            const manque = /manqué/.test(m.contenu);
            return (
              <div key={m.id}>
                {separateur && <div className="chat-day"><span>{j}</span></div>}
                <div className={`chat-call-log ${manque ? "is-missed" : ""}`}>
                  {manque ? <PhoneMissed size={15} /> : m.fichier?.appel === "video" ? <Video size={15} /> : <Phone size={15} />}
                  {m.contenu}{!manque && m.fichier?.duree ? ` · ${duree(m.fichier.duree)}` : ""} · {heure(m.created_at)}
                </div>
              </div>
            );
          }
          const mien = m.auteur_id === moi;
          const auteur = auteurs[m.auteur_id];
          const memeAuteur = !separateur && messages.at(i - 1)?.auteur_id === m.auteur_id && messages.at(i - 1)?.type !== "systeme";
          const cite = m.reponse_a ? parId.get(m.reponse_a) : null;
          const reactions = Object.entries(m.reactions ?? {}).filter(([, l]) => l.length);
          const f = m.fichier;
          return (
            <div key={m.id}>
              {separateur && <div className="chat-day"><span>{j}</span></div>}
              <div className={`chat-bubble-row ${mien ? "is-mine" : ""} ${memeAuteur ? "is-follow" : ""}`}>
                {groupe && !mien && <span className="chat-bubble-avatar">{!memeAuteur && <Avatar p={{ photo: auteur?.photo ?? null, prenom: auteur?.nom ?? "?", pseudo: "?" }} />}</span>}
                <div
                  className={`chat-bubble ${m.envoi ? "is-sending" : ""} ${m.supprime ? "is-deleted" : ""} ${f && ["image", "video"].includes(m.type) ? "has-media" : ""}`}
                  onContextMenu={(e) => { e.preventDefault(); if (!m.envoi && !m.supprime) setMenu(m.id); }}
                >
                  {groupe && !mien && !memeAuteur && <strong className="chat-author">{auteur?.nom ?? "Membre"}</strong>}
                  {m.supprime ? <p><em>🚫 Ce message a été supprimé</em></p> : (
                    <>
                      {cite && (
                        <div className="chat-quote">
                          <strong>{cite.auteur_id === moi ? "Vous" : auteurs[cite.auteur_id]?.nom ?? "Membre"}</strong>
                          <span>{cite.supprime ? "Message supprimé" : cite.contenu || (cite.fichier?.nom ?? "Pièce jointe")}</span>
                        </div>
                      )}
                      {f && m.type === "image" && (f.cle
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <a href={lienFichier(f)} target="_blank" rel="noreferrer"><img src={lienFichier(f)} alt={f.nom} className="chat-media" loading="lazy" /></a>
                        : <div className="chat-media chat-media-wait"><Loader2 className="spin" /> {m.progres ?? 0}%</div>)}
                      {f && m.type === "video" && (f.cle ? <video src={lienFichier(f)} controls preload="metadata" className="chat-media" /> : <div className="chat-media chat-media-wait"><Loader2 className="spin" /> {m.progres ?? 0}%</div>)}
                      {f && m.type === "audio" && (f.cle
                        ? <div className="chat-audio"><Mic size={16} /><audio src={lienFichier(f)} controls preload="none" /><small>{duree(f.duree)}</small></div>
                        : <div className="chat-audio"><Loader2 size={16} className="spin" /> Envoi de la note vocale…</div>)}
                      {f && m.type === "fichier" && (
                        <a className="chat-file" href={f.cle ? lienFichier(f, true) : undefined}>
                          <FileText size={26} />
                          <span><strong>{f.nom}</strong><small>{tailleFichier(f.taille)}{!f.cle ? ` · envoi ${m.progres ?? 0}%` : ""}</small></span>
                          {f.cle && <Download size={16} />}
                        </a>
                      )}
                      {m.type === "direct" && (
                        <div className="chat-live">
                          <Radio size={18} /><span>{m.contenu}</span>
                          {m.lien && <Link href={m.lien} className="btn-hero-red btn-sm">Rejoindre</Link>}
                        </div>
                      )}
                      {m.contenu && m.type !== "direct" && <Texte texte={m.contenu} />}
                    </>
                  )}
                  <time>
                    {m.modifie_le && !m.supprime && <em>modifié · </em>}
                    {m.envoi ? "envoi…" : heure(m.created_at)}
                    {mien && !m.envoi && !m.supprime && (estLu(m) ? <CheckCheck size={14} className="chat-read" /> : <Check size={14} />)}
                  </time>
                  {reactions.length > 0 && (
                    <div className="chat-reactions">
                      {reactions.map(([e, l]) => (
                        <button key={e} type="button" className={l.includes(moi) ? "is-mine" : ""} onClick={() => reagir(m, e)} title={l.map((id) => (id === moi ? "Vous" : auteurs[id]?.nom ?? "Membre")).join(", ")}>
                          {e} {l.length > 1 ? l.length : ""}
                        </button>
                      ))}
                    </div>
                  )}
                  {!m.envoi && !m.supprime && (
                    <button type="button" className="chat-bubble-more" onClick={(e) => { e.stopPropagation(); setMenu(menu === m.id ? null : m.id); }} aria-label="Actions">⌄</button>
                  )}
                  {menu === m.id && (
                    <div className="chat-menu" onClick={(e) => e.stopPropagation()}>
                      <div className="chat-menu-reac">{EMOJIS_RAPIDES.map((e) => <button key={e} type="button" onClick={() => reagir(m, e)}>{e}</button>)}</div>
                      {peutEcrire && <button type="button" onClick={() => { setReponse(m); setMenu(null); zone.current?.focus(); }}><CornerUpLeft size={15} /> Répondre</button>}
                      {m.contenu && <button type="button" onClick={() => { navigator.clipboard?.writeText(m.contenu); setMenu(null); }}><Copy size={15} /> Copier</button>}
                      {f?.cle && <a href={lienFichier(f, true)} onClick={() => setMenu(null)}><Download size={15} /> Télécharger</a>}
                      {mien && m.type === "texte" && Date.now() - new Date(m.created_at).getTime() < 15 * 60000 && <button type="button" onClick={() => modifier(m)}><Pencil size={15} /> Modifier</button>}
                      {(mien || estAdmin) && <button type="button" className="is-danger" onClick={() => supprimer(m)}><Trash2 size={15} /> Supprimer pour tous</button>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      {erreur && <p className="chat-error" role="alert">{erreur} <button type="button" onClick={() => setErreur("")} aria-label="Fermer"><X size={14} /></button></p>}

      {!peutEcrire ? (
        <p className="chat-readonly">Seuls les administrateurs peuvent écrire dans ce groupe d&#39;annonces.</p>
      ) : (
        <div className="chat-compose-wrap">
          {(reponse || edition) && (
            <div className="chat-reply-bar">
              <div>
                <strong>{edition ? "Modifier le message" : `Réponse à ${reponse!.auteur_id === moi ? "vous-même" : auteurs[reponse!.auteur_id]?.nom ?? "Membre"}`}</strong>
                <span>{(edition ?? reponse)!.contenu || (edition ?? reponse)!.fichier?.nom}</span>
              </div>
              <button type="button" onClick={() => { setReponse(null); if (edition) { setEdition(null); setTexte(""); } }} aria-label="Annuler"><X size={16} /></button>
            </div>
          )}
          {emojis && <div className="chat-emoji-panel">{EMOJIS.map((e) => <button key={e} type="button" onClick={() => setTexte((t) => t + e)}>{e}</button>)}</div>}
          {enregistre ? (
            <div className="chat-compose chat-recording">
              <button type="button" onClick={() => arreterVocal(true)} aria-label="Annuler la note vocale" className="chat-ico-btn"><Trash2 size={18} /></button>
              <span className="chat-rec-dot" /> <span>Enregistrement… {duree(tempsVocal) || "0:00"}</span>
              <button type="button" onClick={() => arreterVocal(false)} aria-label="Envoyer la note vocale"><Square size={16} /></button>
            </div>
          ) : (
            <form className="chat-compose" onSubmit={envoyer}>
              <button type="button" className="chat-ico-btn" onClick={() => setEmojis((v) => !v)} aria-label="Émojis"><Smile size={20} /></button>
              <button type="button" className="chat-ico-btn" onClick={() => fichierInput.current?.click()} aria-label="Joindre un fichier"><Paperclip size={20} /></button>
              <input ref={fichierInput} type="file" multiple hidden onChange={(e) => envoyerFichiers(e.target.files)} />
              <textarea
                ref={zone}
                value={texte}
                onChange={(e) => { setTexte(e.target.value); signalerFrappe(); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); envoyer(); }
                  if (e.key === "Escape") { setReponse(null); setEdition(null); }
                }}
                onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); envoyerFichiers(e.clipboardData.files); } }}
                placeholder="Écrire un message…"
                rows={1}
                maxLength={4000}
                aria-label="Votre message"
              />
              {texte.trim() || edition
                ? <button type="submit" aria-label="Envoyer"><Send size={18} /></button>
                : <button type="button" onClick={demarrerVocal} aria-label="Enregistrer une note vocale"><Mic size={18} /></button>}
            </form>
          )}
        </div>
      )}
    </section>
  );
}
