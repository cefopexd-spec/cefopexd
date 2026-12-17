/* En-tête officiel visible seulement à l'impression (rapports, journaux, fiches, badges) */
export default function EnteteImpression({ titre, detail }: { titre: string; detail?: string }) {
  const edite = new Date().toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Lome" });
  return (
    <header className="imp-entete" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-cefopexd.png" alt="" />
      <div>
        <strong>{titre}</strong>
        <span>Centre de Formation Professionnelle d&#39;Excellence de Dévikinmé · Lomé, Togo</span>
        <small>{detail ? `${detail} · ` : ""}Édité le {edite}</small>
      </div>
    </header>
  );
}
