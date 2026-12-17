/* =============================================
   CEFOPEXD LIVE INSTALLABLE À PART (iPhone, iPad, Android, Chromebook, ordinateur)
   Une icône distincte de l'application du site, qui ouvre directement la visio.
   ============================================= */
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      id: "/visio",
      name: "CeFoPExD Visio — la visioconférence du CeFoPExD",
      short_name: "CeFoPExD Visio",
      description: "Réunions, cours en ligne, conférences et grands événements en direct du CeFoPExD.",
      lang: "fr",
      start_url: "/visio?source=application",
      scope: "/",
      display: "standalone",
      display_override: ["window-controls-overlay", "standalone"],
      orientation: "any",
      background_color: "#070B2E",
      theme_color: "#070B2E",
      categories: ["education", "productivity", "business"],
      icons: [
        { src: "/live/cefolive-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/live/cefolive-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/live/cefolive-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      shortcuts: [
        { name: "Rejoindre avec un code", short_name: "Rejoindre", url: "/visio/rejoindre", icons: [{ src: "/live/cefolive-192.png", sizes: "192x192" }] },
        { name: "Nouvelle réunion", short_name: "Nouvelle", url: "/visio/nouvelle", icons: [{ src: "/live/cefolive-192.png", sizes: "192x192" }] },
        { name: "Agenda des sessions", short_name: "Agenda", url: "/visio/agenda", icons: [{ src: "/live/cefolive-192.png", sizes: "192x192" }] },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
