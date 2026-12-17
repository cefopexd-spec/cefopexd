import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, FileText, Mail, Phone, UserRound } from "lucide-react";
import ListeDocuments, { type DocumentDb } from "@/components/ListeDocuments";
import PrintButton from "@/components/PrintButton";
import { requireGestion } from "@/lib/session";
import { roleLabel } from "@/lib/roles";
import { urlsPhotos } from "@/lib/fichiers";
import Onglets from "../../Onglets";
import EnteteImpression from "@/components/EnteteImpression";

export const metadata: Metadata = { title: "Fiche de pointage" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ mois?: string }> };
type Ligne = {
  personne_id: string; categorie: "personnel" | "apprenant"; profil_id: string | null; apprenant_id: string | null;
  nom: string | null; prenom: string | null; matricule: string | null; role: string | null; service: string | null;
  filiere: string | null; departement: string | null; jour: string; arrivee: string | null; depart: string | null;
  heure_prevue: string | null; retard_min: number; depart_anticipe: boolean; methode: string | null; statut: string; motif: string | null;
};

const STATUTS: Record<string, { l: string; c: string }> = {
  present: { l: "À l'heure", c: "is-ok" }, retard: { l: "En retard", c: "is-late" }, absent: { l: "Absent", c: "is-ko" },
  permission: { l: "Permission", c: "is-progress" }, repos: { l: "Repos", c: "" }, attendu: { l: "Attendu", c: "" },
};
const heure = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "—");
const duree = (a: string | null, d: string | null) => {
  if (!a || !d) return "—";
  const m = Math.max(0, Math.round((new Date(d).getTime() - new Date(a).getTime()) / 60000));
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};

/* =============================================
   FICHE D'UNE PERSONNE : identité, statut, filière ou service, documents (CV, diplômes…)
   et tableau de tous ses pointages, jour par jour (arrivée, départ, durée, retard)
   ============================================= */
export default async function FichePointage({ params, searchParams }: Props) {
  const { id } = await params;
  const p = await searchParams;
  const { supabase, role } = await requireGestion("pointage");
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const mois = /^\d{4}-\d{2}$/.test(p.mois ?? "") ? p.mois! : aujourdhui.slice(0, 7);
  const debut = `${mois}-01`;
  const finMois = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const fin = finMois > aujourdhui ? aujourdhui : finMois;

  const { data, error } = await supabase.rpc("statuts_pointage", { p_debut: debut, p_fin: fin < debut ? debut : fin, p_categorie: "tous", p_personne: id });
  const lignes = ((data ?? []) as Ligne[]).sort((a, b) => b.jour.localeCompare(a.jour));
  const x = lignes[0];
  if (!x && !error) notFound();

  // Identité complète et documents
  const apprenant = x?.apprenant_id
    ? (await supabase.from("apprenants").select("id, telephone, email, adresse, date_naissance, annee_academique, niveau_etude, statut, photo_path, created_at, tuteur_nom, tuteur_telephone").eq("id", x.apprenant_id).maybeSingle()).data
    : null;
  const profil = x?.profil_id
    ? (await supabase.from("profils").select("id, email, telephone, photo_path, photo_url, role, service, statut, created_at").eq("id", x.profil_id).maybeSingle()).data
    : null;
  const filtreDocs = [x?.apprenant_id && `apprenant_id.eq.${x.apprenant_id}`, x?.profil_id && `proprietaire_id.eq.${x.profil_id}`].filter(Boolean).join(",");
  const { data: docs } = filtreDocs
    ? await supabase.from("documents").select("id, categorie, titre, nom_fichier, taille, type_mime, created_at").or(filtreDocs).order("created_at", { ascending: false }).limit(50)
    : { data: [] };
  const cheminPhoto = (apprenant?.photo_path as string | null) ?? profil?.photo_path ?? null;
  const photo = cheminPhoto ? (await urlsPhotos(supabase, [cheminPhoto])).get(cheminPhoto) : profil?.photo_url ?? null;

  // Bilan de la période
  const ouvres = lignes.filter((l) => !["repos", "attendu"].includes(l.statut));
  const compte = (s: string) => lignes.filter((l) => l.statut === s).length;
  const presents = compte("present") + compte("retard");
  const taux = ouvres.length ? Math.round((presents / ouvres.length) * 100) : 0;
  const minutes = lignes.reduce((t, l) => t + (l.arrivee && l.depart ? Math.max(0, (new Date(l.depart).getTime() - new Date(l.arrivee).getTime()) / 60000) : 0), 0);
  const retardTotal = lignes.reduce((t, l) => t + (l.retard_min || 0), 0);
  const precedent = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  const suivant = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 1)).toISOString().slice(0, 7);
  const nomMois = new Date(`${mois}-15T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <EnteteImpression titre="Fiche de pointage" detail={`${x?.prenom ?? ""} ${x?.nom ?? ""} · ${nomMois}`} />
      <div className="g-page-head">
        <Link href={`/gestion/pointage?cat=${x?.categorie ?? "personnel"}`} className="g-back no-print">← Tableau du pointage</Link>
        <div className="pt-fiche-tete">
          <span className="pt-fiche-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo ? <img src={photo} alt="" /> : <UserRound size={34} />}
          </span>
          <div>
            <h1>{x?.prenom} {x?.nom}</h1>
            <p>
              {x?.categorie === "apprenant"
                ? <>Apprenant · {x.matricule ?? "sans matricule"} · {x.filiere ?? "filière non définie"}{x.departement ? ` (${x.departement})` : ""}</>
                : <>Personnel · {roleLabel(x?.role ?? "")}{x?.service ? ` · ${x.service}` : ""}</>}
            </p>
            <p className="pt-fiche-contacts">
              {(apprenant?.telephone || profil?.telephone) && <a href={`tel:${apprenant?.telephone || profil?.telephone}`}><Phone size={13} /> {apprenant?.telephone || profil?.telephone}</a>}
              {(apprenant?.email || profil?.email) && <a href={`mailto:${apprenant?.email || profil?.email}`}><Mail size={13} /> {apprenant?.email || profil?.email}</a>}
            </p>
          </div>
        </div>
        <div className="g-actions no-print">
          {x?.apprenant_id && <Link href={`/gestion/apprenants/${x.apprenant_id}`} className="btn-hero-ghost btn-sm"><FileText size={15} /> Dossier complet de l&#39;apprenant</Link>}
          {x?.profil_id && ["dg", "admin"].includes(role) && <Link href={`/gestion/comptes?q=${encodeURIComponent(`${x.prenom ?? ""} ${x.nom ?? ""}`.trim())}`} className="btn-hero-ghost btn-sm"><UserRound size={15} /> Compte et rôle</Link>}
          <PrintButton label="Imprimer la fiche / PDF" />
        </div>
      </div>
      <div className="no-print"><Onglets actif="jour" gestion={role === "dg" || role === "admin"} /></div>
      {error && <div className="form-error" role="alert">{error.message}</div>}

      <div className="g-month-nav no-print">
        <Link href={`?mois=${precedent}`} className="btn-hero-ghost btn-sm">← Mois précédent</Link>
        <strong><CalendarDays size={16} /> {nomMois}</strong>
        {suivant <= aujourdhui.slice(0, 7) && <Link href={`?mois=${suivant}`} className="btn-hero-ghost btn-sm">Mois suivant →</Link>}
      </div>

      <div className="g-stats">
        <div className="g-stat"><strong>{taux}%</strong><span>Taux de présence</span></div>
        <div className="g-stat is-ok"><strong>{compte("present")}</strong><span>Jours à l&#39;heure</span></div>
        <div className="g-stat is-late"><strong>{compte("retard")}</strong><span>Retards ({retardTotal} min)</span></div>
        <div className="g-stat is-ko"><strong>{compte("absent")}</strong><span>Absences</span></div>
        <div className="g-stat is-progress"><strong>{compte("permission")}</strong><span>Permissions</span></div>
        <div className="g-stat"><strong>{Math.floor(minutes / 60)} h</strong><span>Temps de présence</span></div>
      </div>

      <section className="g-card">
        <div className="g-card-head"><h2>Pointages de {nomMois}</h2></div>
        <div className="g-table-wrap">
          <table className="g-table">
            <thead><tr><th>Date</th><th>Arrivée</th><th>Départ</th><th>Durée</th><th>Retard</th><th>Statut</th><th>Moyen</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.jour}>
                  <td>{new Date(`${l.jour}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })}</td>
                  <td>{heure(l.arrivee)}</td>
                  <td>{heure(l.depart)}{l.depart_anticipe && <small className="g-danger"> (anticipé)</small>}</td>
                  <td>{duree(l.arrivee, l.depart)}</td>
                  <td>{l.retard_min > 0 ? `${l.retard_min} min` : "—"}</td>
                  <td><span className={`statut ${STATUTS[l.statut]?.c ?? ""}`}>{STATUTS[l.statut]?.l ?? l.statut}</span>{l.motif && <small> · {l.motif}</small>}</td>
                  <td>{l.methode === "qr" ? "QR (téléphone)" : l.methode === "badge" ? "Badge" : l.methode === "manuel" ? "Saisie" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {apprenant && (
        <section className="g-card">
          <div className="g-card-head"><h2>Parcours</h2></div>
          <ul className="pt-fiche-infos">
            <li><span>Statut</span><strong>{apprenant.statut}</strong></li>
            <li><span>Année académique</span><strong>{apprenant.annee_academique ?? "—"}</strong></li>
            <li><span>Niveau d&#39;étude</span><strong>{apprenant.niveau_etude ?? "—"}</strong></li>
            <li><span>Inscrit depuis</span><strong>{new Date(apprenant.created_at).toLocaleDateString("fr-FR")}</strong></li>
            {apprenant.tuteur_nom && <li><span>Tuteur</span><strong>{apprenant.tuteur_nom}{apprenant.tuteur_telephone ? ` · ${apprenant.tuteur_telephone}` : ""}</strong></li>}
          </ul>
        </section>
      )}

      <section className="g-card">
        <div className="g-card-head"><h2>Documents (CV, diplômes, pièces…)</h2></div>
        {(docs ?? []).length ? <ListeDocuments documents={(docs ?? []) as DocumentDb[]} /> : <p className="g-empty">Aucun document déposé.</p>}
      </section>
    </>
  );
}
