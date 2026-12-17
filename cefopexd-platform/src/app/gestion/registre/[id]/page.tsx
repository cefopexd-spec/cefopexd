import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarCheck, FileText, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import ActionForm from "@/components/forms/ActionForm";
import ListeDocuments, { type DocumentDb } from "@/components/ListeDocuments";
import PrintButton from "@/components/PrintButton";
import { requireGestion } from "@/lib/session";
import { categorieAdhesionLabel, dateHeure, familleDuRole, FAMILLES, roleLabel, STATUTS_INSCRIPTION } from "@/lib/roles";
import { urlsPhotos } from "@/lib/fichiers";
import { majFiche } from "../actions";
import EnteteImpression from "@/components/EnteteImpression";

export const metadata: Metadata = { title: "Dossier personnel" };
type Props = { params: Promise<{ id: string }> };
type Profil = Record<string, string | null | boolean | string[]> & { id: string; role: string; statut: string; pseudo: string; created_at: string };

const val = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const STATUT: Record<string, string> = { valide: "Validé", en_attente: "En attente", refuse: "Refusé" };

/* =============================================
   DOSSIER D'UNE PERSONNE : identité, catégorie, parcours, pré-inscriptions,
   documents déposés (CV, diplômes, pièces…) et archives ; modification par le DG
   ============================================= */
export default async function DossierPage({ params }: Props) {
  const { id } = await params;
  const { supabase, role } = await requireGestion("registre");
  const { data } = await supabase.from("profils").select("*").eq("id", id).maybeSingle();
  if (!data || data.role === "principal") notFound();
  const p = data as Profil;
  const [{ data: apprenant }, { data: inscriptions }, photos] = await Promise.all([
    supabase.from("apprenants").select("id, matricule, statut, niveau_etude, annee_academique, tuteur_nom, tuteur_telephone, created_at, filieres(nom)").eq("profil_id", id).maybeSingle(),
    supabase.from("inscriptions").select("id, filiere, niveau_etude, statut, created_at").eq("user_id", id).order("created_at", { ascending: false }),
    urlsPhotos(supabase, [p.photo_path as string | null]),
  ]);
  const filtre = [`proprietaire_id.eq.${id}`, apprenant?.id && `apprenant_id.eq.${apprenant.id}`, ...(inscriptions ?? []).map((i) => `inscription_id.eq.${i.id}`)].filter(Boolean).join(",");
  const { data: docs } = await supabase.from("documents").select("id, categorie, titre, nom_fichier, taille, type_mime, created_at").or(filtre).order("created_at", { ascending: false }).limit(200);
  const photo = (p.photo_path && photos.get(p.photo_path as string)) || (p.photo_url as string | null);
  const nom = [p.prenom, p.nom].filter(Boolean).join(" ") || p.pseudo;
  const filiere = (() => { const f = apprenant?.filieres as { nom: string } | { nom: string }[] | null | undefined; return Array.isArray(f) ? f[0]?.nom : f?.nom; })();
  const famille = FAMILLES.find((f) => f.cle === familleDuRole(p.role))?.label;
  const pointage = ["apprenant", "professeur", "admin", "secretaire", "comptable", "surveillant", "webmaster", "pedagogique", "dg", "fondateur"].includes(p.role);
  const estDG = role === "dg";

  return (
    <>
      <EnteteImpression titre="Dossier individuel" />
      <div className="g-page-head no-print">
        <Link href="/gestion/registre" className="tv-retour"><ArrowLeft size={16} /> Registre des inscrits</Link>
      </div>
      <section className="g-card rg-dossier-tete">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo ? <img src={photo} alt="" className="rg-photo" /> : <span className="rg-photo"><UserRound size={40} /></span>}
        <div>
          <h1>{nom}</h1>
          <p>{roleLabel(p.role)}{famille ? ` · ${famille}` : ""}{filiere ? ` · ${filiere}` : ""}{apprenant?.matricule ? ` · matricule ${apprenant.matricule}` : ""}</p>
          <p className="rg-contacts">
            {p.email && <a href={`mailto:${p.email}`}><Mail size={14} /> {String(p.email)}</a>}
            {p.telephone && <a href={`tel:${String(p.telephone).replace(/\s/g, "")}`}><Phone size={14} /> {String(p.telephone)}</a>}
          </p>
          <span className={`g-badge ${p.statut === "valide" ? "is-ok" : p.statut === "refuse" ? "is-ko" : "is-pending"}`}>{STATUT[p.statut] ?? p.statut}</span>
        </div>
        <div className="rg-dossier-actions no-print">
          <PrintButton label="Imprimer le dossier / PDF" />
          {pointage && <Link href={`/gestion/pointage/personne/${id}`} className="btn-hero-ghost btn-sm"><CalendarCheck size={15} /> Pointages</Link>}
          {estDG && <Link href="/gestion/comptes?filtre=tous" className="btn-hero-ghost btn-sm"><ShieldCheck size={15} /> Rôle et accès</Link>}
        </div>
      </section>

      <section className="g-card">
        <div className="g-card-head"><h2>Informations</h2></div>
        <ul className="pt-fiche-infos">
          <li><span>Nom</span><strong>{val(p.nom)}</strong></li>
          <li><span>Prénom(s)</span><strong>{val(p.prenom)}</strong></li>
          <li><span>Pseudo</span><strong>{val(p.pseudo)}</strong></li>
          <li><span>Date de naissance</span><strong>{p.date_naissance ? new Date(String(p.date_naissance)).toLocaleDateString("fr-FR") : "—"}</strong></li>
          <li><span>Lieu de naissance</span><strong>{val(p.lieu_naissance)}</strong></li>
          <li><span>Catégorie</span><strong>{roleLabel(p.role)}</strong></li>
          {p.categorie_membre && <li><span>Profil d&#39;adhésion</span><strong>{categorieAdhesionLabel(String(p.categorie_membre))}</strong></li>}
          <li><span>Activité / fonction</span><strong>{val(p.fonction)}</strong></li>
          <li><span>Structure</span><strong>{val(p.organisation)}</strong></li>
          <li><span>Service</span><strong>{val(p.service)}</strong></li>
          {p.acces_demande && <li><span>Accès demandé</span><strong>{roleLabel(String(p.acces_demande))} (à confirmer par le DG)</strong></li>}
          <li><span>Inscrit le</span><strong>{dateHeure(p.created_at)}</strong></li>
          <li><span>Validé le</span><strong>{p.valide_le ? dateHeure(String(p.valide_le)) : "—"}</strong></li>
          {p.motif && <li className="rg-large"><span>Motif / message</span><strong>{String(p.motif)}</strong></li>}
          {p.parcours && <li className="rg-large"><span>Parcours</span><strong>{String(p.parcours)}</strong></li>}
        </ul>
      </section>

      {apprenant && (
        <section className="g-card">
          <div className="g-card-head"><h2>Parcours au centre</h2></div>
          <ul className="pt-fiche-infos">
            <li><span>Matricule</span><strong>{val(apprenant.matricule)}</strong></li>
            <li><span>Filière</span><strong>{val(filiere)}</strong></li>
            <li><span>Statut</span><strong>{val(apprenant.statut)}</strong></li>
            <li><span>Année académique</span><strong>{val(apprenant.annee_academique)}</strong></li>
            <li><span>Niveau d&#39;étude</span><strong>{val(apprenant.niveau_etude)}</strong></li>
            <li><span>Tuteur</span><strong>{apprenant.tuteur_nom ? `${apprenant.tuteur_nom}${apprenant.tuteur_telephone ? ` · ${apprenant.tuteur_telephone}` : ""}` : "—"}</strong></li>
          </ul>
        </section>
      )}

      {(inscriptions ?? []).length > 0 && (
        <section className="g-card">
          <div className="g-card-head"><h2>Pré-inscriptions</h2></div>
          <table className="g-table">
            <thead><tr><th>Date</th><th>Filière</th><th>Niveau</th><th>Étape</th><th className="no-print" /></tr></thead>
            <tbody>
              {(inscriptions ?? []).map((i) => (
                <tr key={i.id}>
                  <td>{dateHeure(i.created_at)}</td><td>{val(i.filiere)}</td><td>{val(i.niveau_etude)}</td>
                  <td>{STATUTS_INSCRIPTION[i.statut]?.label ?? i.statut}</td>
                  <td className="no-print"><Link href={`/gestion/inscriptions/${i.id}`}>Ouvrir le dossier</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="g-card">
        <div className="g-card-head"><h2><FileText size={18} /> Documents et archives ({(docs ?? []).length})</h2></div>
        {(docs ?? []).length ? <ListeDocuments documents={(docs ?? []) as DocumentDb[]} /> : <p className="g-empty">Aucun document déposé.</p>}
      </section>

      {estDG && (
        <ActionForm action={majFiche} submitLabel="Enregistrer les modifications" className="g-card g-form no-print" submitClassName="btn-hero-primary">
          <h2 className="form-section-title">Modifier les informations</h2>
          <input type="hidden" name="id" value={id} />
          <div className="form-grid">
            <label className="field"><span>Prénom(s)</span><input name="prenom" defaultValue={String(p.prenom ?? "")} /></label>
            <label className="field"><span>Nom</span><input name="nom" defaultValue={String(p.nom ?? "")} /></label>
            <label className="field"><span>Téléphone</span><input name="telephone" defaultValue={String(p.telephone ?? "")} /></label>
            <label className="field"><span>Date de naissance</span><input type="date" name="date_naissance" defaultValue={String(p.date_naissance ?? "")} /></label>
            <label className="field"><span>Lieu de naissance</span><input name="lieu_naissance" defaultValue={String(p.lieu_naissance ?? "")} /></label>
            <label className="field"><span>Activité / fonction</span><input name="fonction" defaultValue={String(p.fonction ?? "")} /></label>
            <label className="field"><span>Structure</span><input name="organisation" defaultValue={String(p.organisation ?? "")} /></label>
            <label className="field"><span>Service</span><input name="service" defaultValue={String(p.service ?? "")} /></label>
          </div>
        </ActionForm>
      )}
    </>
  );
}
