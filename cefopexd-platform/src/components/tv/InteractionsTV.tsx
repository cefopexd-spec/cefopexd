"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellRing, Heart, Loader2, MessageCircle, Send, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Stats = { jaime: number; commentaires: number; vues: number; aime: boolean; abonne: boolean; abonnes: number };
type Commentaire = { id: string; auteur_id: string; auteur_nom: string | null; texte: string; created_at: string };

const quand = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
};

/* =============================================
   J'AIME · COMMENTAIRES · ABONNEMENT (notifications des nouvelles vidéos)
   ============================================= */
export default function InteractionsTV({ contenu, moi, gestion }: { contenu: string; moi: string | null; gestion: boolean }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [liste, setListe] = useState<Commentaire[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const router = useRouter();
  const connexion = `/connexion?next=${encodeURIComponent(`/tv?v=${contenu}`)}`;

  const charger = useCallback(async () => {
    const sb = createClient();
    const [s, c] = await Promise.all([
      sb.rpc("tv_stats", { p_id: contenu }),
      sb.from("tv_commentaires").select("id, auteur_id, auteur_nom, texte, created_at").eq("contenu_id", contenu).order("created_at", { ascending: false }).limit(100),
    ]);
    if (!s.error && s.data) setStats(s.data as Stats);
    if (!c.error) setListe((c.data ?? []) as Commentaire[]);
  }, [contenu]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStats(null); setListe([]); setErreur("");
    void charger();
  }, [charger]);

  const aimer = async () => {
    if (!moi) { router.push(connexion); return; }
    setStats((s) => (s ? { ...s, aime: !s.aime, jaime: s.jaime + (s.aime ? -1 : 1) } : s));
    const { data, error } = await createClient().rpc("tv_jaimer", { p_id: contenu });
    if (error) { setErreur(error.message); void charger(); return; }
    const r = data as { aime: boolean; total: number };
    setStats((s) => (s ? { ...s, aime: r.aime, jaime: r.total } : s));
  };

  const abonner = async () => {
    if (!moi) { router.push(connexion); return; }
    const sb = createClient();
    const deja = stats?.abonne;
    setStats((s) => (s ? { ...s, abonne: !deja, abonnes: s.abonnes + (deja ? -1 : 1) } : s));
    const { error } = deja ? await sb.from("tv_abonnes").delete().eq("profil_id", moi) : await sb.from("tv_abonnes").insert({ profil_id: moi });
    if (error) { setErreur(error.message); void charger(); }
  };

  const commenter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moi || !texte.trim()) return;
    setOccupe(true); setErreur("");
    const { error } = await createClient().from("tv_commentaires").insert({ contenu_id: contenu, auteur_id: moi, texte: texte.trim().slice(0, 1000) });
    setOccupe(false);
    if (error) { setErreur(error.message.includes("row-level") ? "Votre compte doit être validé pour commenter." : error.message); return; }
    setTexte("");
    void charger();
  };

  const retirer = async (id: string) => {
    if (!window.confirm("Supprimer ce commentaire ?")) return;
    const { error } = await createClient().from("tv_commentaires").delete().eq("id", id);
    if (error) setErreur(error.message);
    void charger();
  };

  if (!stats) return null; // vidéo non publiée ou interactions pas encore disponibles

  return (
    <div className="tv-inter">
      <div className="tv-inter-boutons">
        <button type="button" className={`tv-inter-btn ${stats.aime ? "is-on is-coeur" : ""}`} onClick={aimer} aria-pressed={stats.aime}>
          <Heart size={17} fill={stats.aime ? "currentColor" : "none"} /> J&#39;aime <b>{stats.jaime}</b>
        </button>
        <button type="button" className={`tv-inter-btn ${ouvert ? "is-on" : ""}`} onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
          <MessageCircle size={17} /> Commentaires <b>{stats.commentaires}</b>
        </button>
        <button type="button" className={`tv-inter-btn ${stats.abonne ? "is-on is-abonne" : "is-rouge"}`} onClick={abonner} aria-pressed={stats.abonne}>
          {stats.abonne ? <BellRing size={17} /> : <Bell size={17} />} {stats.abonne ? "Abonné · notifications activées" : "S'abonner"} <b>{stats.abonnes}</b>
        </button>
      </div>
      {erreur && <p className="tv-inter-erreur" role="alert">{erreur}</p>}
      {ouvert && (
        <div className="tv-commentaires">
          {moi ? (
            <form onSubmit={commenter} className="tv-com-form">
              <textarea value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={1000} rows={2} placeholder="Ajouter un commentaire…" />
              <button type="submit" className="btn-hero-red btn-sm" disabled={occupe || !texte.trim()}>{occupe ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Publier</button>
            </form>
          ) : <p className="tv-com-connexion"><Link href={connexion}>Connectez-vous</Link> pour commenter, aimer et recevoir les nouvelles vidéos.</p>}
          {liste.length === 0 ? <p className="tv-vide">Soyez le premier à commenter.</p> : (
            <ul className="tv-com-liste">
              {liste.map((c) => (
                <li key={c.id}>
                  <span className="tv-com-avatar">{(c.auteur_nom ?? "?").charAt(0).toUpperCase()}</span>
                  <div>
                    <p><strong>{c.auteur_nom ?? "Membre"}</strong> <small>{quand(c.created_at)}</small></p>
                    <p className="tv-com-texte">{c.texte}</p>
                  </div>
                  {(c.auteur_id === moi || gestion) && <button type="button" className="tv-com-suppr" onClick={() => retirer(c.id)} aria-label="Supprimer le commentaire"><Trash2 size={14} /></button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
