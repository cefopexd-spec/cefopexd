/* =============================================
   CEFOPEXD LIVE — application de bureau (Windows, Linux, macOS, Chromebook Linux)
   Édité par le CeFoPExD. L'application ouvre la plateforme de visioconférence du centre
   dans une fenêtre dédiée, avec caméra, micro, partage d'écran et liens d'invitation.
   ============================================= */
const { app, BrowserWindow, Menu, Notification, desktopCapturer, dialog, ipcMain, session, shell, nativeImage } = require("electron");
const path = require("path");

const SITE = "https://www.cefopexd.com";
const ACCUEIL = `${SITE}/visio?source=bureau`;
const HOTES = ["www.cefopexd.com", "cefopexd.com"];
const VERSION = app.getVersion();
const ICONE = nativeImage.createFromPath(path.join(__dirname, "icone.png"));

app.setName("CeFoPExD Live");
if (process.platform === "win32") app.setAppUserModelId("com.cefopexd.live");

let fenetre = null;
let lienEnAttente = null;

/* ---------- Liens d'invitation : cefopexd-live://rejoindre?code=xxx-xxx-xxx ---------- */
const PROTOCOLE = "cefopexd-live";
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(PROTOCOLE, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(PROTOCOLE);
}
function adresseDuLien(lien) {
  try {
    const u = new URL(lien);
    const code = (u.searchParams.get("code") || u.pathname.replace(/\//g, "")).replace(/[^a-zA-Z-]/g, "").slice(0, 11);
    return code ? `${SITE}/visio/rejoindre?code=${encodeURIComponent(code)}` : ACCUEIL;
  } catch {
    return ACCUEIL;
  }
}
function ouvrirLien(lien) {
  const cible = adresseDuLien(lien);
  if (fenetre) {
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.show();
    fenetre.focus();
    fenetre.loadURL(cible);
  } else {
    lienEnAttente = cible;
  }
}

// Une seule fenêtre CeFoPExD Live à la fois
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const lien = argv.find((a) => a.startsWith(`${PROTOCOLE}://`));
    if (lien) ouvrirLien(lien);
    else if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); }
  });
  app.on("open-url", (e, lien) => { e.preventDefault(); ouvrirLien(lien); });
  app.whenReady().then(demarrer);
}

const estDuCentre = (adresse) => {
  try { return HOTES.includes(new URL(adresse).hostname); } catch { return false; }
};

/* ---------- Partage d'écran : choix de l'écran ou de la fenêtre ---------- */
function choisirSource() {
  return new Promise(async (resolve) => {
    const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
    const choix = new BrowserWindow({
      parent: fenetre, modal: true, width: 860, height: 620, resizable: true, minimizable: false, maximizable: false,
      title: "Partager votre écran", backgroundColor: "#070B2E", icon: ICONE, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, "choix-ecran-preload.js"), contextIsolation: true, sandbox: true },
    });
    let fini = false;
    const terminer = (id) => {
      if (fini) return;
      fini = true;
      ipcMain.removeHandler("ecran:sources");
      ipcMain.removeAllListeners("ecran:choix");
      resolve(sources.find((s) => s.id === id) || null);
      if (!choix.isDestroyed()) choix.close();
    };
    ipcMain.handle("ecran:sources", () => sources.map((s) => ({ id: s.id, nom: s.name, ecran: s.id.startsWith("screen"), apercu: s.thumbnail.toDataURL() })));
    ipcMain.on("ecran:choix", (_e, id) => terminer(id));
    choix.on("closed", () => terminer(null));
    choix.loadFile(path.join(__dirname, "choix-ecran.html"));
  });
}

/* ---------- Vérification des nouvelles versions ---------- */
async function verifierVersion() {
  try {
    const r = await fetch(`${SITE}/api/logiciels/cefopexd-live`, { headers: { "User-Agent": `CeFoPExDLive/${VERSION}` } });
    if (!r.ok) return;
    const { version } = await r.json();
    const plusRecente = (a, b) => {
      const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
      for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
      return false;
    };
    if (version && plusRecente(version, VERSION) && Notification.isSupported()) {
      const n = new Notification({ title: "CeFoPExD Live", body: `La version ${version} est disponible. Cliquez pour la télécharger.`, icon: ICONE });
      n.on("click", () => shell.openExternal(`${SITE}/logiciels#cefopexd-live`));
      n.show();
    }
  } catch { /* hors ligne */ }
}

/* ---------- Menu en français ---------- */
function menu() {
  const aller = (chemin) => () => fenetre && fenetre.loadURL(`${SITE}${chemin}`);
  return Menu.buildFromTemplate([
    {
      label: "CeFoPExD Live",
      submenu: [
        { label: "Accueil Live", accelerator: "CmdOrCtrl+H", click: aller("/visio?source=bureau") },
        { label: "Nouvelle réunion", accelerator: "CmdOrCtrl+N", click: aller("/visio/nouvelle") },
        { label: "Rejoindre avec un code", accelerator: "CmdOrCtrl+J", click: aller("/visio/rejoindre") },
        { label: "Programmer une réunion (lien, date, répétition)", accelerator: "CmdOrCtrl+P", click: aller("/classe/programmer?type=reunion") },
        { type: "separator" },
        { label: "Agenda des sessions", accelerator: "CmdOrCtrl+D", click: aller("/visio/agenda") },
        { label: "Enregistrements (replays)", click: aller("/visio/enregistrements") },
        { label: "Tester caméra et micro", click: aller("/visio/materiel") },
        { type: "separator" },
        { label: "CeFoPExD Chat (messagerie)", click: () => shell.openExternal(`${SITE}/messagerie`) },
        { type: "separator" },
        { label: "Quitter", role: "quit" },
      ],
    },
    {
      label: "Édition",
      submenu: [
        { label: "Annuler", role: "undo" }, { label: "Rétablir", role: "redo" }, { type: "separator" },
        { label: "Couper", role: "cut" }, { label: "Copier", role: "copy" }, { label: "Coller", role: "paste" }, { label: "Tout sélectionner", role: "selectAll" },
      ],
    },
    {
      label: "Affichage",
      submenu: [
        { label: "Recharger", role: "reload" },
        { label: "Plein écran", role: "togglefullscreen" },
        { type: "separator" },
        { label: "Zoom avant", role: "zoomIn" }, { label: "Zoom arrière", role: "zoomOut" }, { label: "Taille normale", role: "resetZoom" },
      ],
    },
    {
      label: "Aide",
      submenu: [
        { label: "Site du CeFoPExD", click: () => shell.openExternal(SITE) },
        { label: "Logiciels CeFoPExD", click: () => shell.openExternal(`${SITE}/logiciels`) },
        { label: "Rechercher une mise à jour", click: verifierVersion },
        { type: "separator" },
        {
          label: "À propos de CeFoPExD Live",
          click: () => dialog.showMessageBox(fenetre, {
            type: "info", icon: ICONE, title: "À propos", message: `CeFoPExD Live ${VERSION}`,
            detail: "La visioconférence du CeFoPExD — Centre de Formation Professionnelle d'Excellence de Dévikinmé, Lomé (Togo).\n© CeFoPExD. Tous droits réservés.",
          }),
        },
      ],
    },
  ]);
}

/* ---------- Démarrage ---------- */
function demarrer() {
  const ses = session.defaultSession;
  ses.setUserAgent(`${ses.getUserAgent().replace(/Electron\/\S+\s?/, "")} CeFoPExDLive/${VERSION} (Bureau)`);

  // Caméra, micro, partage d'écran et notifications : seulement pour le site du centre
  const AUTORISES = ["media", "display-capture", "notifications", "fullscreen", "clipboard-sanitized-write", "speaker-selection"];
  ses.setPermissionRequestHandler((wc, permission, rappel) => rappel(estDuCentre(wc.getURL()) && AUTORISES.includes(permission)));
  ses.setPermissionCheckHandler((_wc, permission, origine) => estDuCentre(origine) && AUTORISES.includes(permission));
  ses.setDisplayMediaRequestHandler(async (_req, rappel) => {
    const source = await choisirSource();
    if (source) rappel({ video: source, audio: process.platform === "win32" ? "loopback" : undefined });
    else rappel({});
  });

  Menu.setApplicationMenu(menu());
  fenetre = new BrowserWindow({
    width: 1320, height: 840, minWidth: 900, minHeight: 600,
    title: "CeFoPExD Live", icon: ICONE, backgroundColor: "#070B2E", show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  fenetre.once("ready-to-show", () => fenetre.show());

  // Les autres sites s'ouvrent dans le navigateur
  fenetre.webContents.setWindowOpenHandler(({ url }) => {
    // Caméra supplémentaire (USB, HDMI, OBS Virtual Camera) : fenêtre séparée, la réunion continue
    if (estDuCentre(url) && new URL(url).pathname.startsWith("/live-camera")) {
      return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 820, title: "Caméra CeFoPExD Live", autoHideMenuBar: true, backgroundColor: "#070B2E" } };
    }
    if (estDuCentre(url)) { fenetre.loadURL(url); return { action: "deny" }; }
    shell.openExternal(url);
    return { action: "deny" };
  });
  fenetre.webContents.on("will-navigate", (e, url) => {
    if (!estDuCentre(url) && !url.startsWith("file:")) { e.preventDefault(); shell.openExternal(url); }
  });
  // Hors ligne : page d'attente avec nouvel essai
  fenetre.webContents.on("did-fail-load", (_e, code, _desc, url, principal) => {
    if (principal && code !== -3) fenetre.loadFile(path.join(__dirname, "hors-ligne.html"), { query: { retour: url || ACCUEIL } });
  });

  const lien = process.argv.find((a) => a.startsWith(`${PROTOCOLE}://`));
  fenetre.loadURL(lienEnAttente || (lien ? adresseDuLien(lien) : ACCUEIL));
  lienEnAttente = null;
  setTimeout(verifierVersion, 8000);
}

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) demarrer(); });
