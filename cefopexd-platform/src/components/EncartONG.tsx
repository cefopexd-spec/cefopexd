import { ArrowUpRight, Globe2, HeartHandshake } from "lucide-react";

/* =============================================
   L'ONG DU CENTRE : KTGW Togo (KommTogoGehweiter), porteuse du projet CeFoPExD
   ============================================= */
export const ONG = {
  nom: "KTGW Togo",
  nomComplet: "KommTogoGehweiter Togo",
  url: "https://www.ktgw.tg",
  slogan: "Former aujourd'hui les bâtisseurs du Togo de demain",
  resume: "ONG togolaise engagée depuis 2018 pour l'éducation, la formation professionnelle bilingue et l'autonomisation des jeunes, en particulier des jeunes femmes.",
};

export default function EncartONG({ variante = "carte" }: { variante?: "carte" | "compact" }) {
  if (variante === "compact") {
    return (
      <a href={ONG.url} target="_blank" rel="noopener" className="ong-compact">
        <HeartHandshake size={18} />
        <span>Le CeFoPExD est un projet de l&#39;ONG <strong>{ONG.nom}</strong>. <em>Visiter ktgw.tg</em></span>
        <ArrowUpRight size={15} />
      </a>
    );
  }
  return (
    <aside className="ong-carte" aria-label={`Notre ONG : ${ONG.nom}`}>
      <span className="ong-ico"><HeartHandshake size={26} /></span>
      <div className="ong-texte">
        <span className="ong-kicker">Notre ONG</span>
        <h2>Le CeFoPExD est un projet de {ONG.nom}</h2>
        <p>{ONG.nomComplet} : {ONG.resume} Formation aux métiers, création d&#39;entreprise, clubs d&#39;allemand, internat pour jeunes filles et environnement.</p>
      </div>
      <a href={ONG.url} target="_blank" rel="noopener" className="btn-hero-primary ong-btn"><Globe2 size={17} /> Visiter ktgw.tg <ArrowUpRight size={15} /></a>
    </aside>
  );
}
