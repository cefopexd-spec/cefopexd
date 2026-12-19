/* =============================================
   RÔLES, TYPES DE DEMANDEURS ET RUBRIQUES DE GESTION
   ============================================= */

export type Role =
  | "visiteur" | "candidat" | "membre" | "apprenant" | "parent" | "professeur"
  | "surveillant" | "comptable" | "secretaire" | "webmaster" | "admin" | "pedagogique"
  | "dg" | "fondateur" | "principal";

/* =============================================
   ORGANIGRAMME DU CENTRE : chaque rôle appartient à une famille
   ============================================= */
export type Famille = "direction" | "administration" | "enseignants" | "apprenants" | "communaute" | "public";

export const ROLES: { value: Role; label: string; famille: Famille; mission: string }[] = [
  // Direction
  { value: "fondateur", label: "Président Fondateur", famille: "direction", mission: "Dirige le centre : accès total, valide les inscriptions, les publications, les comptes et les rôles." },
  { value: "dg", label: "Directeur Général", famille: "direction", mission: "Mêmes droits que la Direction : validation des inscriptions, publications, comptes et rapports." },
  { value: "pedagogique", label: "Directeur des études", famille: "direction", mission: "Pédagogie : filières, matières, professeurs, présences, permissions et rapports." },
  // Administration & services
  { value: "admin", label: "Administration (RAF)", famille: "administration", mission: "Dossiers d'inscription définitive, apprenants, documents, professeurs, paiements." },
  { value: "secretaire", label: "Secrétariat", famille: "administration", mission: "Accueil, pré-inscriptions, apprenants, permissions et retards, publications, documents." },
  { value: "comptable", label: "Comptabilité / caisse", famille: "administration", mission: "Encaissement des frais, reçus imprimables, suivi des paiements par apprenant." },
  { value: "surveillant", label: "Surveillant général", famille: "administration", mission: "Discipline : appel et présences, permissions, absences et retards." },
  { value: "webmaster", label: "Gestionnaire du site (Studio)", famille: "administration", mission: "Construit et publie le site, cartes d'étudiant, documents PDF." },
  // Corps enseignant
  { value: "professeur", label: "Professeur / formateur", famille: "enseignants", mission: "Appel de ses classes, consultation des apprenants, rapports." },
  // Apprenants & familles
  { value: "apprenant", label: "Apprenant (matricule)", famille: "apprenants", mission: "Son espace : présences, annonces, demandes de permission, messagerie." },
  { value: "parent", label: "Parent / tuteur", famille: "apprenants", mission: "Suivi de son enfant : présences, annonces, demandes, échanges avec le centre." },
  // Communauté (adhésion simple)
  { value: "membre", label: "Membre de la communauté", famille: "communaute", mission: "Adhérent : intervenant, partenaire, participant aux cours, colloques et événements ; messagerie et espace personnel." },
  // Public
  { value: "candidat", label: "Candidat (nouvel inscrit)", famille: "public", mission: "A déposé une pré-inscription : suit sa demande jusqu'à la validation." },
  { value: "visiteur", label: "Visiteur", famille: "public", mission: "Compte créé, sans accès particulier." },
  // Accès technique, hors organigramme
  { value: "principal", label: "Accès principal (technique)", famille: "direction", mission: "Accès total permanent de maintenance du système." },
];
export const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r;

export const FAMILLES: { cle: Famille; label: string; aide: string }[] = [
  { cle: "direction", label: "Direction", aide: "Président Fondateur, Directeur Général, Directeur des études" },
  { cle: "administration", label: "Administration & services", aide: "Administration, secrétariat, comptabilité, surveillance, site" },
  { cle: "enseignants", label: "Corps enseignant", aide: "Professeurs et formateurs" },
  { cle: "apprenants", label: "Apprenants & familles", aide: "Apprenants inscrits et leurs parents" },
  { cle: "communaute", label: "Membres & intervenants", aide: "Adhérents : intervenants, partenaires, participants, anciens étudiants" },
  { cle: "public", label: "Candidats & visiteurs", aide: "Nouveaux inscrits en attente et visiteurs" },
];
export const familleDuRole = (r: string): Famille => ROLES.find((x) => x.value === r)?.famille ?? "public";
export const rolesDeFamille = (f: Famille) => ROLES.filter((r) => r.famille === f && r.value !== "principal").map((r) => r.value);

/* Rôles ayant tous les droits de la Direction (traités comme « dg » pour les autorisations) */
export const ROLES_DIRECTION: Role[] = ["fondateur", "dg", "principal"];
/* Droits effectifs : le Président Fondateur et l'accès principal ont les droits du DG */
export const droitsDuRole = (r: Role): Role => (ROLES_DIRECTION.includes(r) ? "dg" : r);

/* Responsables dont la Direction crée directement le compte (connexion par e-mail ou pseudo + mot de passe) */
export const ROLES_RESPONSABLES: Role[] = ["fondateur", "dg", "pedagogique", "admin", "secretaire", "comptable", "surveillant", "webmaster", "professeur"];

/* Rôles qui construisent et publient le site (Studio CeFoPExD) */
export const ROLES_STUDIO: Role[] = ["dg", "webmaster"];

export const TYPES_DEMANDEUR = [
  { value: "etudiant", label: "Étudiant(e) / futur(e) apprenant(e)" },
  { value: "parent", label: "Parent d'élève ou tuteur" },
  { value: "stage", label: "Particulier — demande de stage" },
  { value: "emploi", label: "Particulier — demande d'emploi" },
  { value: "administration", label: "Personnel de l'administration / enseignant" },
  { value: "autre", label: "Autre demande" },
] as const;
export const typeLabel = (t: string | null | undefined) =>
  TYPES_DEMANDEUR.find((x) => x.value === t)?.label ?? "—";

/* Documents à joindre selon le type de demande (la photo d'identité est toujours demandée) */
export const CATEGORIES_DOCUMENT: Record<string, string> = {
  photo: "Photo d'identité",
  cv: "CV",
  lettre_motivation: "Lettre de motivation",
  diplome: "Diplôme",
  acte_naissance: "Acte de naissance",
  piece_identite: "Pièce d'identité",
  attestation: "Attestation",
  bulletin: "Bulletin de notes",
  rapport: "Rapport",
  justificatif: "Justificatif",
  autre: "Autre document",
};
export const DOCUMENTS_PAR_TYPE: Record<string, { categorie: string; requis?: boolean }[]> = {
  etudiant: [{ categorie: "acte_naissance" }, { categorie: "diplome" }, { categorie: "piece_identite" }],
  parent: [{ categorie: "piece_identite" }],
  stage: [{ categorie: "cv", requis: true }, { categorie: "lettre_motivation" }, { categorie: "attestation" }],
  emploi: [{ categorie: "cv", requis: true }, { categorie: "lettre_motivation" }, { categorie: "diplome" }],
  administration: [{ categorie: "cv", requis: true }, { categorie: "diplome" }],
  autre: [{ categorie: "justificatif" }],
};
export const DOCUMENTS_INSCRIPTION = ["acte_naissance", "diplome", "bulletin", "piece_identite"];

/* Personnel ayant accès à l'espace de gestion (droits effectifs) */
export const ROLES_PERSONNEL: Role[] = ["dg", "pedagogique", "admin", "secretaire", "comptable", "surveillant", "webmaster", "professeur"];
const TOUS: Role[] = ROLES_PERSONNEL;

/* Catégories de la plateforme (messagerie, annuaire) */
export const CATEGORIES_MEMBRES: { key: string; label: string; roles: string[] }[] = [
  { key: "fondateurs", label: "Fondateurs & Direction", roles: ["fondateur", "principal", "dg", "pedagogique"] },
  { key: "administration", label: "Administration & services", roles: ["admin", "secretaire", "comptable", "surveillant", "webmaster"] },
  { key: "professeurs", label: "Professeurs", roles: ["professeur"] },
  { key: "apprenants", label: "Étudiants / apprenants", roles: ["apprenant"] },
  { key: "parents", label: "Parents & tuteurs", roles: ["parent"] },
  { key: "communaute", label: "Membres & intervenants", roles: ["membre"] },
  { key: "autres", label: "Autres membres", roles: ["visiteur", "candidat"] },
];
export const categorieMembre = (role: string) => CATEGORIES_MEMBRES.find((c) => c.roles.includes(role)) ?? CATEGORIES_MEMBRES[CATEGORIES_MEMBRES.length - 1];

/* =============================================
   ADHÉSION SIMPLE (personnel, professeurs, intervenants, partenaires…)
   Les étudiants passent, eux, par la pré-inscription.
   ============================================= */
export const CATEGORIES_ADHESION: { value: string; label: string; aide: string; icone: string }[] = [
  { value: "personnel", label: "Personnel du centre", aide: "Administration, secrétariat, services. La Direction confirme ensuite votre poste.", icone: "briefcase" },
  { value: "professeur", label: "Professeur / formateur", aide: "Vous enseignez au centre ou souhaitez y donner des cours. La Direction confirme votre accès.", icone: "presentation" },
  { value: "intervenant", label: "Intervenant / conférencier", aide: "Colloques, séminaires, ateliers, masterclass.", icone: "mic" },
  { value: "partenaire", label: "Partenaire / entreprise", aide: "Entreprise, ONG, institution, établissement partenaire.", icone: "handshake" },
  { value: "participant", label: "Participant aux événements", aide: "Cours ouverts, programmes, conférences et activités du centre.", icone: "ticket" },
  { value: "ancien", label: "Ancien étudiant", aide: "Restez en lien avec le centre et son réseau.", icone: "graduation-cap" },
  { value: "parent", label: "Parent / tuteur", aide: "Suivi d'un apprenant inscrit au centre.", icone: "users" },
  { value: "autre", label: "Autre", aide: "Toute autre personne souhaitant rejoindre la plateforme.", icone: "user" },
];
export const categorieAdhesionLabel = (v: string | null | undefined) => CATEGORIES_ADHESION.find((c) => c.value === v)?.label ?? "—";

export const INTERETS_ADHESION: { value: string; label: string }[] = [
  { value: "cours", label: "Cours en ligne" },
  { value: "colloques", label: "Colloques & conférences" },
  { value: "evenements", label: "Événements & directs" },
  { value: "programmes", label: "Programmes & projets" },
  { value: "formations", label: "Formations courtes" },
  { value: "enseigner", label: "Enseigner / intervenir" },
  { value: "partenariat", label: "Partenariat" },
  { value: "reseau", label: "Réseau & messagerie" },
];

/* Services (départements) du personnel pour le pointage */
export const SERVICES_PERSONNEL = [
  "Direction générale", "Administration", "Secrétariat", "Pédagogie", "Corps enseignant",
  "Comptabilité & finances", "Surveillance & discipline", "Site & communication",
  "Technique & maintenance", "Sécurité & entretien", "Autre service",
];
export const serviceParDefaut = (role: string) =>
  ({ dg: "Direction générale", fondateur: "Direction générale", principal: "Direction générale", admin: "Administration",
     secretaire: "Secrétariat", pedagogique: "Pédagogie", professeur: "Corps enseignant", comptable: "Comptabilité & finances",
     surveillant: "Surveillance & discipline", webmaster: "Site & communication" } as Record<string, string>)[role] ?? "Autre service";

/* Rubriques de l'espace de gestion et rôles qui y ont accès par défaut.
   La Direction peut restreindre ou élargir les rubriques de chaque personne (colonne profils.sections). */
export const SECTIONS_GESTION = [
  { key: "tableau", label: "Tableau de bord", href: "/gestion", roles: TOUS },
  { key: "profil", label: "Mon profil", href: "/gestion/profil", roles: TOUS },
  { key: "recherche", label: "Recherche", href: "/gestion/recherche", roles: TOUS },
  { key: "pointage", label: "Pointage & contrôle", href: "/gestion/pointage", roles: ["dg", "pedagogique", "admin", "secretaire", "surveillant"] },
  { key: "visiteurs", label: "Visiteurs & portail", href: "/gestion/visiteurs", roles: ["dg", "admin", "secretaire", "surveillant", "pedagogique"] },
  { key: "classes", label: "Classe virtuelle", href: "/gestion/classes", roles: ["dg", "pedagogique", "admin", "secretaire"] },
  { key: "comptes", label: "Comptes & rôles", href: "/gestion/comptes", roles: ["dg"] },
  { key: "registre", label: "Registre des inscrits", href: "/gestion/registre", roles: ["dg", "admin", "secretaire"] },
  { key: "validations", label: "Validation des comptes", href: "/gestion/validations", roles: ["dg", "admin", "secretaire", "webmaster"] },
  { key: "inscriptions", label: "Inscriptions", href: "/gestion/inscriptions", roles: ["dg", "admin", "secretaire", "webmaster"] },
  { key: "apprenants", label: "Apprenants & cartes", href: "/gestion/apprenants", roles: TOUS },
  { key: "paiements", label: "Paiements & reçus", href: "/gestion/paiements", roles: ["dg", "admin", "comptable", "secretaire"] },
  { key: "presences", label: "Présences", href: "/gestion/presences", roles: ["dg", "pedagogique", "admin", "secretaire", "surveillant", "professeur"] },
  { key: "demandes", label: "Permissions & retards", href: "/gestion/demandes", roles: ["dg", "pedagogique", "admin", "secretaire", "surveillant"] },
  { key: "professeurs", label: "Professeurs", href: "/gestion/professeurs", roles: ["dg", "pedagogique", "admin"] },
  { key: "filieres", label: "Filières & matières", href: "/gestion/filieres", roles: ["dg", "pedagogique", "admin"] },
  { key: "publications", label: "Publications", href: "/gestion/publications", roles: ["dg", "pedagogique", "admin", "secretaire"] },
  { key: "documents", label: "Documents", href: "/gestion/documents", roles: ["dg", "admin", "secretaire"] },
  { key: "messages", label: "Annonces aux groupes", href: "/gestion/messages", roles: TOUS },
  { key: "rapports", label: "Rapports", href: "/gestion/rapports", roles: TOUS },
  { key: "statistiques", label: "Statistiques du site & logiciels", href: "/gestion/statistiques", roles: ["dg", "admin", "webmaster"] },
  { key: "avis", label: "Avis & commentaires", href: "/gestion/avis", roles: ["dg", "admin", "webmaster"] },
  { key: "tv", label: "CeFoPExD TV & vidéos", href: "/gestion/tv", roles: ["dg", "admin", "webmaster", "secretaire"] },
  { key: "logiciels", label: "Logiciels à télécharger", href: "/gestion/logiciels", roles: TOUS },
  { key: "site", label: "Studio du site", href: "/gestion/site", roles: ["dg", "webmaster"] },
  { key: "journal", label: "Journal des actions", href: "/gestion/journal", roles: ["dg"] },
] as const;
export type SectionKey = (typeof SECTIONS_GESTION)[number]["key"];

/* Rubriques toujours ouvertes au personnel */
const TOUJOURS: string[] = ["tableau", "profil", "recherche"];

export function sectionsAutorisees(role: string, sections: string[] | null): SectionKey[] {
  if (role === "dg" || ROLES_DIRECTION.includes(role as Role)) return SECTIONS_GESTION.map((s) => s.key);
  const parDefaut = SECTIONS_GESTION.filter((s) => (s.roles as readonly string[]).includes(role)).map((s) => s.key);
  if (!sections) return parDefaut;
  return SECTIONS_GESTION.filter((s) => TOUJOURS.includes(s.key) || sections.includes(s.key)).map((s) => s.key);
}

/* Date et heure lisibles pour toutes les validations */
export const dateHeure = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }) : "";

/* Circuit des inscriptions */
export const STATUTS_INSCRIPTION: Record<string, { label: string; className: string; etape: number }> = {
  en_attente: { label: "Reçue — en attente", className: "is-pending", etape: 1 },
  en_traitement: { label: "En traitement (secrétariat)", className: "is-progress", etape: 2 },
  transmis_admin: { label: "Transmise à l'administration", className: "is-progress", etape: 3 },
  dossier_complet: { label: "Dossier soumis à la Direction", className: "is-progress", etape: 4 },
  valide: { label: "Inscription validée", className: "is-ok", etape: 5 },
  refuse: { label: "Non retenue", className: "is-ko", etape: 5 },
};

export const STATUTS_PRESENCE = [
  { value: "present", label: "Présent" },
  { value: "absent", label: "Absent" },
  { value: "retard", label: "En retard" },
  { value: "excuse", label: "Absence excusée" },
] as const;

/* Situation du jour issue du pointage */
export const STATUTS_POINTAGE: Record<string, { label: string; className: string }> = {
  present: { label: "À l'heure", className: "is-ok" },
  retard: { label: "En retard", className: "is-late" },
  absent: { label: "Absent", className: "is-ko" },
  permission: { label: "Permission / congé", className: "is-progress" },
  attendu: { label: "Attendu", className: "is-pending" },
  repos: { label: "Jour non ouvré", className: "is-muted" },
};
export const TYPES_DEMANDE: Record<string, string> = {
  permission: "Permission", absence: "Absence", retard: "Retard", conge: "Congé", mission: "Mission", autre: "Autre demande",
};

/* Classe virtuelle */
export const TYPES_SESSION: Record<string, string> = {
  cours: "Cours en ligne", reunion: "Réunion", evenement: "Grand événement en direct", direct: "Direct",
};
export const ACCES_SESSION: Record<string, string> = {
  filiere: "Apprenants de la filière (et détenteurs d'une clé)",
  personnel: "Tout le personnel (administration et professeurs)",
  administration: "Administration uniquement (direction, secrétariat, gestion)",
  apprenants: "Tous les apprenants inscrits (et le personnel)",
  membres: "Tous les membres inscrits de la plateforme",
  invites: "Uniquement les personnes invitées",
  selection: "Uniquement les publics cochés ci-dessous (et les invités)",
  public: "Lien public : toute personne ayant le lien, même sans compte (formulaire d'entrée)",
  groupe: "Membres d'un groupe de discussion",
};
/* Publics à cocher : ils reçoivent le lien (notification et e-mail) */
export const PUBLICS_LIVE: { value: string; label: string; detail: string }[] = [
  { value: "apprenants", label: "Apprenants", detail: "Tous les apprenants inscrits et actifs" },
  { value: "professeurs", label: "Professeurs", detail: "Tous les formateurs" },
  { value: "personnel", label: "Personnel", detail: "Administration et professeurs" },
  { value: "administration", label: "Administration", detail: "Direction, secrétariat, gestion, comptabilité" },
];
export const STATUTS_SESSION: Record<string, { label: string; className: string }> = {
  programmee: { label: "Programmé", className: "is-pending" },
  en_direct: { label: "En direct", className: "is-live" },
  terminee: { label: "Terminé", className: "is-muted" },
  annulee: { label: "Annulé", className: "is-ko" },
};

/* Pièces du dossier d'inscription définitive */
export const PIECES = [
  "Copie du dernier diplôme",
  "Copie de l'acte de naissance",
  "2 photos d'identité",
  "Copie de la pièce d'identité",
  "Certificat de résidence",
];
