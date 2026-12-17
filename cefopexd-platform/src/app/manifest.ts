import type { MetadataRoute } from "next";

/* =============================================
   APPLICATION INSTALLABLE (téléphone, iPhone, tablette, ordinateur)
   ============================================= */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CeFoPExD — Centre de Formation Professionnelle d'Excellence",
    short_name: "CeFoPExD",
    description: "Inscriptions, scolarité, CeFoPExD Chat, CeFoPExD Visio et CeFoPExD Campus.",
    lang: "fr",
    start_url: "/?source=application",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#0B1C94",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "CeFoPExD Chat", short_name: "Chat", url: "/messagerie", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "CeFoPExD Visio", short_name: "Visio", url: "/visio", icons: [{ src: "/live/cefolive-192.png", sizes: "192x192" }] },
      { name: "CeFoPExD Campus", short_name: "Campus", url: "/classe", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Mon espace", url: "/mon-espace", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
