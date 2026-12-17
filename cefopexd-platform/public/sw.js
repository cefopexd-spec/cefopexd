/* =============================================
   SERVICE WORKER — application CeFoPExD (fonctionne aussi sans Internet)
   - fichiers statiques (_next/static, icônes, images, logos) : gardés sur le téléphone
   - pages publiques : réseau d'abord, copie gardée pour les ouvrir sans Internet
   - POINTAGE : la page « pointer sans Internet » est gardée avec tous ses fichiers ;
     sans connexion, /pointage… y mène automatiquement (le QR scanné est conservé)
   - jamais de cache pour les données privées (API, authentification, fichiers)
   ============================================= */
const VERSION = "cefopexd-v5";
const HORS_LIGNE = "/hors-ligne";
const POINTAGE_HORS_LIGNE = "/pointage/hors-ligne";
const PAGES_GARDEES = [HORS_LIGNE, POINTAGE_HORS_LIGNE, "/", "/a-propos", "/formations", "/contact", "/informations", "/tv"];
const FICHIERS_GARDES = ["/logo-cefopexd.png", "/logo-mark.png", "/icons/icon-192.png", "/manifest.webmanifest"];

/* Garde une page et tous les fichiers (scripts, styles, polices) dont elle a besoin */
async function garderPage(cache, chemin) {
  try {
    const rep = await fetch(chemin, { credentials: "same-origin", cache: "no-store" });
    if (!rep.ok || rep.redirected) return;
    const html = await rep.clone().text();
    await cache.put(chemin, rep);
    const fichiers = [...new Set((html.match(/\/_next\/static\/[^"'\s)\\]+/g) || []))];
    await Promise.all(fichiers.map(async (f) => {
      if (await cache.match(f)) return;
      try { const r = await fetch(f); if (r.ok) await cache.put(f, r); } catch { /* fichier ignoré */ }
    }));
  } catch { /* hors ligne pendant l'installation */ }
}

async function toutGarder() {
  const cache = await caches.open(VERSION);
  await Promise.all(FICHIERS_GARDES.map(async (f) => { try { const r = await fetch(f); if (r.ok) await cache.put(f, r); } catch { /* ignoré */ } }));
  for (const p of PAGES_GARDEES) await garderPage(cache, p);
}

self.addEventListener("install", (event) => {
  event.waitUntil(toutGarder());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((c) => c !== VERSION).map((c) => caches.delete(c))))
  );
  self.clients.claim();
});

/* L'application demande de rafraîchir les copies (une fois par jour, avec Internet) */
self.addEventListener("message", (event) => {
  if (event.data === "cefopexd:garder") event.waitUntil(toutGarder());
});

const PRIVE = ["/api/", "/auth/", "/fichier/", "/gestion", "/mon-espace", "/mon-compte", "/messagerie", "/connexion", "/pointage", "/classe", "/visio", "/rejoindre", "/adhesion", "/inscription"];
const STATIQUE = (p) => p.startsWith("/_next/static/") || p.startsWith("/icons/") || p.startsWith("/images/") || p.startsWith("/logo-") || p === "/manifest.webmanifest";

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Fichiers statiques : cache d'abord
  if (STATIQUE(url.pathname)) {
    event.respondWith(
      caches.match(req).then((trouve) => trouve || fetch(req).then((rep) => {
        if (rep.ok) {
          const copie = rep.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copie));
        }
        return rep;
      }))
    );
    return;
  }

  if (req.mode !== "navigate") return;

  // Pointage sans Internet : page gardée, mise à jour dès que le réseau répond
  if (url.pathname === POINTAGE_HORS_LIGNE) {
    event.respondWith(
      fetch(req)
        .then((rep) => {
          if (rep.ok && !rep.redirected) { const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(POINTAGE_HORS_LIGNE, copie)); }
          return rep;
        })
        .catch(() => caches.match(POINTAGE_HORS_LIGNE).then((t) => t || caches.match(HORS_LIGNE)))
    );
    return;
  }

  // Pages : réseau d'abord ; hors ligne -> copie gardée, pointage sans Internet ou page « hors ligne »
  const privee = PRIVE.some((p) => url.pathname.startsWith(p));
  event.respondWith(
    fetch(req)
      .then((rep) => {
        if (!privee && rep.ok) {
          const copie = rep.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copie));
        }
        return rep;
      })
      .catch(async () => {
        if (url.pathname.startsWith("/pointage")) {
          const q = new URLSearchParams(url.search);
          if (url.pathname === "/pointage" && !q.get("scan")) q.set("scan", "1");
          const suite = q.toString();
          return Response.redirect(`${self.location.origin}${POINTAGE_HORS_LIGNE}${suite ? `?${suite}` : ""}`, 302);
        }
        return (await caches.match(req)) || (await caches.match(url.pathname)) || caches.match(HORS_LIGNE);
      })
  );
});
