/* =============================================
   CATALOGUE DES LOGICIELS DU CEFOPEXD
   Les fichiers d'installation sont publiés comme « versions » (releases) du dépôt GitHub du centre :
   étiquette <prefixe>v<version>, ex. « cefopexd-live-v1.0.0 ».
   Pour ajouter un logiciel : une entrée ici + ses fichiers publiés avec le même préfixe.
   ============================================= */
export const DEPOT = "cefopexd-spec/cefopexd";

export type Plateforme = "windows" | "android" | "linux" | "chromebook" | "iphone" | "mac" | "web";

export type Fichier = { plateforme: Plateforme; libelle: string; motif: RegExp; aide: string };

export type Logiciel = {
  id: string;
  nom: string;
  slogan: string;
  description: string;
  icone: string;
  prefixe?: string;          // étiquette des versions publiées
  web: string;               // ouvrir dans le navigateur
  fichiers: Fichier[];
  fonctions: string[];
  bientot?: boolean;
  /* fichiers servis directement par le site (public/telechargements), utilisés quand la version GitHub ne les contient pas */
  secours?: { version: string; date: string; fichiers: { nom: string; taille: number }[] };
};

export const LOGICIELS: Logiciel[] = [
  {
    id: "cefopexd-live",
    nom: "CeFoPExD Visio",
    slogan: "La visioconférence du CeFoPExD",
    description: "Réunions, cours en ligne, conférences, colloques et grands événements en direct, avec partage d'écran, discussion, mains levées et enregistrement.",
    icone: "/live/cefolive-192.png",
    prefixe: "cefopexd-live-v",
    web: "/visio",
    fichiers: [
      { plateforme: "windows", libelle: "Windows 10 et 11", motif: /Windows.*\.exe$/i, aide: "Installateur .exe (64 bits)" },
      { plateforme: "android", libelle: "Android", motif: /Android.*\.apk$/i, aide: "Téléphones et tablettes, fichier .apk" },
      { plateforme: "linux", libelle: "Linux (AppImage)", motif: /\.AppImage$/i, aide: "Toutes distributions, sans installation" },
      { plateforme: "linux", libelle: "Linux (Debian, Ubuntu)", motif: /\.deb$/i, aide: "Paquet .deb" },
      { plateforme: "chromebook", libelle: "Chromebook (ASUS, Acer, HP…)", motif: /Android.*\.apk$/i, aide: "Application Android, ou installation depuis Chrome" },
      { plateforme: "mac", libelle: "macOS", motif: /\.dmg$/i, aide: "Image disque .dmg" },
    ],
    secours: { version: "1.0.0", date: "2026-12-17T00:00:00Z", fichiers: [{ nom: "CeFoPExD-Live-Android-1.0.0.apk", taille: 3426621 }] },
    fonctions: ["Vidéo HD et son clair", "Partage d'écran", "Salle d'attente et codes", "Mains levées et parole", "Discussion pendant la session", "Enregistrement et replays"],
  },
  {
    id: "cefopexd",
    nom: "Application CeFoPExD",
    slogan: "Tout le centre dans votre poche",
    description: "Le site du centre comme une vraie application : votre espace, CeFoPExD Chat, CeFoPExD Campus, les inscriptions, les annonces et les notifications.",
    icone: "/icons/icon-192.png",
    web: "/",
    fichiers: [],
    fonctions: ["Mon espace personnel", "CeFoPExD Chat (messagerie, appels)", "CeFoPExD Campus (cours en ligne)", "Pré-inscriptions et adhésions", "Notifications"],
  },
];

export const PLATEFORMES: Record<Plateforme, string> = {
  windows: "Windows", android: "Android", linux: "Linux", chromebook: "Chromebook", iphone: "iPhone et iPad", mac: "macOS", web: "Navigateur",
};

type Actif = { name: string; browser_download_url: string; size: number };
type Version = { tag_name: string; name: string; draft: boolean; prerelease: boolean; published_at: string; assets: Actif[] };
export type Publication = { version: string; date: string; fichiers: { fichier: Fichier; url: string; taille: number }[] };

/* Dernière version publiée de chaque logiciel (mise en cache 30 minutes) */
export async function publications(): Promise<Record<string, Publication | null>> {
  const resultat: Record<string, Publication | null> = {};
  let versions: Version[] = [];
  try {
    const r = await fetch(`https://api.github.com/repos/${DEPOT}/releases?per_page=50`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "logiciels-cefopexd" },
      next: { revalidate: 1800 },
    });
    if (r.ok) versions = (await r.json()) as Version[];
  } catch {
    /* hors ligne : boutons « bientôt disponible » */
  }
  for (const l of LOGICIELS) {
    const v = l.prefixe ? versions.find((x) => !x.draft && x.tag_name.startsWith(l.prefixe!)) : undefined;
    const fichiers = l.fichiers.flatMap((f) => {
      const a = v?.assets.find((x) => f.motif.test(x.name));
      if (a) return [{ fichier: f, url: a.browser_download_url, taille: a.size }];
      const s = l.secours?.fichiers.find((x) => f.motif.test(x.nom));
      return s ? [{ fichier: f, url: `/telechargements/${s.nom}`, taille: s.taille }] : [];
    });
    resultat[l.id] = v
      ? { version: v.tag_name.slice(l.prefixe!.length), date: v.published_at, fichiers }
      : l.secours && fichiers.length
        ? { version: l.secours.version, date: l.secours.date, fichiers }
        : null;
  }
  return resultat;
}
