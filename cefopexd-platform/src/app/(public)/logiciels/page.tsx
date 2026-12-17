import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, CheckCircle2, Download, ExternalLink, Laptop, Monitor, ShieldCheck, Smartphone, Tablet, Terminal } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { LOGICIELS, PLATEFORMES, publications, type Plateforme } from "@/lib/logiciels";
import Recommande from "./Recommande";

export const metadata: Metadata = {
  title: "Logiciels CeFoPExD",
  description: "Téléchargez les logiciels du CeFoPExD : CeFoPExD Visio (visioconférence) pour Windows, Android, Linux et Chromebook, et l'application du centre.",
};
export const revalidate = 1800;

const ICONES: Record<Plateforme, typeof Monitor> = {
  windows: Monitor, android: Smartphone, linux: Terminal, chromebook: Laptop, iphone: Tablet, mac: Laptop, web: ExternalLink,
};
const taille = (o: number) => `${Math.round(o / 1048576)} Mo`;

/* =============================================
   LOGICIELS CEFOPEXD — téléchargements par système
   ============================================= */
export default async function LogicielsPage() {
  const pubs = await publications();
  return (
    <>
      <PageHeader
        title="Logiciels CeFoPExD"
        intro="Des logiciels conçus et signés par le centre : la visioconférence CeFoPExD Visio et l'application du CeFoPExD, pour ordinateur, téléphone, tablette et Chromebook."
        crumbs={[{ label: "Logiciels" }]}
      />
      <section className="section">
        <div className="container lg-liste">
          {LOGICIELS.map((l) => {
            const p = pubs[l.id];
            const plateformes = [...new Set(l.fichiers.map((f) => f.plateforme))];
            return (
              <article key={l.id} id={l.id} className="lg-carte">
                <header className="lg-tete">
                  <span className="lg-icone"><Image src={l.icone} alt="" width={84} height={84} /></span>
                  <div>
                    <h2>{l.nom}</h2>
                    <p className="lg-slogan">{l.slogan}</p>
                    <p className="lg-version">
                      <BadgeCheck size={15} /> Édité par le CeFoPExD
                      {p ? <> · version {p.version} du {new Date(p.date).toLocaleDateString("fr-FR")}</> : null}
                    </p>
                  </div>
                </header>
                <p className="lg-description">{l.description}</p>
                <ul className="lg-fonctions">{l.fonctions.map((f) => <li key={f}><CheckCircle2 size={15} /> {f}</li>)}</ul>

                {l.fichiers.length > 0 && (
                  <>
                    <Recommande fichiers={(p?.fichiers ?? []).map((x) => ({ plateforme: x.fichier.plateforme, url: `/telecharger?l=${l.id}&f=${l.fichiers.indexOf(x.fichier)}`, libelle: x.fichier.libelle }))} nom={l.nom} web={l.web} />
                    <div className="lg-plateformes">
                      {plateformes.map((pl) => {
                        const Ico = ICONES[pl];
                        const dispo = (p?.fichiers ?? []).filter((x) => x.fichier.plateforme === pl);
                        const prevus = l.fichiers.filter((f) => f.plateforme === pl);
                        return (
                          <div key={pl} className="lg-plateforme">
                            <h3><Ico size={18} /> {PLATEFORMES[pl]}</h3>
                            {prevus.map((f) => {
                              const d = dispo.find((x) => x.fichier.libelle === f.libelle);
                              return d ? (
                                <a key={f.libelle} href={`/telecharger?l=${l.id}&f=${l.fichiers.indexOf(f)}`} className="lg-telecharger" rel="nofollow">
                                  <Download size={16} /><span><strong>{f.libelle}</strong><small>{f.aide} · {taille(d.taille)}</small></span>
                                </a>
                              ) : (
                                <span key={f.libelle} className="lg-telecharger is-bientot"><Download size={16} /><span><strong>{f.libelle}</strong><small>Bientôt disponible</small></span></span>
                              );
                            })}
                          </div>
                        );
                      })}
                      <div className="lg-plateforme">
                        <h3><Tablet size={18} /> iPhone et iPad</h3>
                        <p className="lg-aide">Ouvrez <Link href={l.web}>{l.nom}</Link> dans Safari, touchez « Partager » puis « Sur l&#39;écran d&#39;accueil ».</p>
                      </div>
                    </div>
                  </>
                )}

                {l.fichiers.length === 0 && (
                  <div className="lg-installer-web">
                    <p>Installez-la directement depuis votre navigateur : menu ⋮ puis « Installer l&#39;application » (Android, Chromebook, ordinateur), ou « Partager → Sur l&#39;écran d&#39;accueil » sur iPhone et iPad.</p>
                    <Link href={l.web} className="btn-hero-primary btn-sm"><ExternalLink size={15} /> Ouvrir {l.nom}</Link>
                  </div>
                )}
              </article>
            );
          })}

          <aside className="lg-confiance">
            <ShieldCheck size={22} />
            <div>
              <strong>Téléchargez uniquement depuis cette page.</strong>
              <p>Les logiciels du CeFoPExD sont publiés par le centre et signés avec sa clé. Sous Windows, si un avertissement s&#39;affiche, choisissez « Informations complémentaires » puis « Exécuter quand même ». Sous Android, autorisez l&#39;installation depuis votre navigateur la première fois.</p>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
