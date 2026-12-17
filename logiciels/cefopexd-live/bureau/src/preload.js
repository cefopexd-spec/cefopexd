/* CeFoPExD Live — informations sur l'application, lisibles par la plateforme */
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("cefopexdLive", { application: "bureau", plateforme: process.platform });
