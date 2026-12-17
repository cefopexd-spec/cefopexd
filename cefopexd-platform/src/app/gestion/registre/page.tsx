import type { Metadata } from "next";
import Link from "next/link";
import { requireGestion } from "@/lib/session";
import { categorieAdhesionLabel, roleLabel } from "@/lib/roles";
import TableRegistre, { type LigneRegistre } from "./TableRegistre";

export const metadata: Metadata = { title: "Registre des inscrits" };
type Props = { searchParams: Promise<{ cat?: string }> };

type Profil = {
  id: string; email: string | null; pseudo: string; nom: string | null; prenom: string | null; telephone: string | null;
  role: string; statut: string; created_at: string; valide_le: string | null; fonction: string | null; service: string | null;
  categorie_membre: string | null; organisation: string | null;
};

/* Catégories du registre : chaque type de personne a sa propre liste */
const CATEGORIES_REGISTRE: { cle: string; label: string; test: (p: Profil) => boolean }[] = [
  { cle: "tous", label: "Tous les inscrits", test: () => true },
  { cle: "direction", label: "Direction", test: (p) => ["fondateur", "dg", "pedagogique"].includes(p.role) },
  { cle: "administration", label: "Administration & services", test: (p) => ["admin", "secretaire", "comptable", "surveillant", "webmaster"].includes(p.role) },
  { cle: "professeurs", label: "Professeurs & formateurs", test: (p) => p.role === "professeur" },
  { cle: "apprenants", label: "Apprenants", test: (p) => p.role === "apprenant" },
  { cle: "parents", label: "Parents & tuteurs", test: (p) => p.role === "parent" },
  { cle: "membres", label: "Membres & intervenants", test: (p) => p.role === "membre" },
  { cle: "candidats", label: "Candidats (pré-inscrits)", test: (p) => p.role === "candidat" },
  { cle: "visiteurs", label: "Visiteurs", test: (p) => p.role === "visiteur" },
  { cle: "attente", label: "En attente de validation", test: (p) => p.statut === "en_attente" },
  { cle: "refuses", label: "Refusés", test: (p) => p.statut === "refuse" },
];
const STATUT: Record<string, string> = { valide: "Validé", en_attente: "En attente", refuse: "Refusé" };
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR", { timeZone: "Africa/Lome" }) : "");

/* =============================================
   REGISTRE DES INSCRITS : toutes les personnes inscrites sur le site, classées par catégorie,
   avec leurs informations, leurs documents et l'accès direct à leur dossier
   ============================================= */
export default async function RegistrePage({ searchParams }: Props) {
  const { cat = "tous" } = await searchParams;
  const { supabase, role } = await requireGestion("registre");
  const [{ data: profils, error }, { data: apprenants }, { data: docs }] = await Promise.all([
    supabase.from("profils").select("id, email, pseudo, nom, prenom, telephone, role, statut, created_at, valide_le, fonction, service, categorie_membre, organisation").neq("role", "principal").order("nom").limit(5000),
    supabase.from("apprenants").select("profil_id, matricule, filieres(nom)").not("profil_id", "is", null).limit(5000),
    supabase.from("documents").select("proprietaire_id").limit(20000),
  ]);
  const liste = (profils ?? []) as Profil[];
  const parApprenant = new Map((apprenants ?? []).map((a) => {
    const f = a.filieres as { nom: string } | { nom: string }[] | null;
    return [a.profil_id as string, { matricule: a.matricule as string | null, filiere: (Array.isArray(f) ? f[0]?.nom : f?.nom) ?? "" }];
  }));
  const nbDocs = new Map<string, number>();
  (docs ?? []).forEach((d) => nbDocs.set(d.proprietaire_id, (nbDocs.get(d.proprietaire_id) ?? 0) + 1));

  const categorie = CATEGORIES_REGISTRE.find((c) => c.cle === cat) ?? CATEGORIES_REGISTRE[0];
  const lignes: LigneRegistre[] = liste.filter(categorie.test).map((p) => {
    const a = parApprenant.get(p.id);
    return {
      id: p.id,
      nom: (p.nom ?? "").toUpperCase(),
      prenom: p.prenom ?? (p.nom ? "" : p.pseudo),
      categorie: categorie.label,
      poste: roleLabel(p.role),
      detail: a?.filiere || p.service || [p.categorie_membre ? categorieAdhesionLabel(p.categorie_membre) : "", p.fonction, p.organisation].filter(Boolean).join(" · "),
      matricule: a?.matricule ?? "",
      email: p.email ?? "",
      telephone: p.telephone ?? "",
      statut: STATUT[p.statut] ?? p.statut,
      inscrit: date(p.created_at),
      valide: date(p.valide_le),
      documents: nbDocs.get(p.id) ?? 0,
      dossier: `/gestion/registre/${p.id}`,
    };
  });
  const compte = (c: (typeof CATEGORIES_REGISTRE)[number]) => liste.filter(c.test).length;

  return (
    <>
      <div className="g-page-head">
        <h1>Registre des inscrits</h1>
        <p>Toutes les personnes inscrites sur le site, classées par catégorie. Ouvrez un dossier pour consulter les informations, les documents déposés et l&#39;historique de chaque personne. Imprimez ou exportez chaque liste séparément.</p>
      </div>
      {error && <div className="form-error" role="alert">{error.message}</div>}
      <nav className="rg-categories" aria-label="Catégories">
        {CATEGORIES_REGISTRE.map((c) => (
          <Link key={c.cle} href={`/gestion/registre?cat=${c.cle}`} className={c.cle === categorie.cle ? "is-active" : ""}>
            {c.label} <span>{compte(c)}</span>
          </Link>
        ))}
      </nav>
      <TableRegistre key={categorie.cle} lignes={lignes} titre={`Registre des inscrits — ${categorie.label}`} peutModifier={role === "dg"} />
    </>
  );
}
