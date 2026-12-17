const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("choixEcran", {
  sources: () => ipcRenderer.invoke("ecran:sources"),
  choisir: (id) => ipcRenderer.send("ecran:choix", id),
});
