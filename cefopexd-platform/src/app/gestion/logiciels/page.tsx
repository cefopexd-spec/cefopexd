import type { Metadata } from "next";
import Link from "next/link";
import { Download, ExternalLink, FolderOpen } from "lucide-react";
import { requireGestion } from "@/lib/session";
import { DEPOT, LOGICIELS, PLATEFORMES, publications } from "@/lib/logiciels";

export const metadata: Metadata = { title: "Logiciels à télécharger" };

const taille = (o: number) => (o > 1048576 ? `${Math.round(o / 1048576)} Mo` : `${Math.round(o / 1024)} Ko`);

/* =============================================
   DOSSIER DES LOGICIELS (gestion) : tous les fichiers d'installation, toutes plateformes,
   pour les installer sur les postes du centre ou les transmettre
   ============================================= */
export default async function LogicielsGestion() {
  await requireGestion("logiciels");
  const pubs = await publications();
  return (
    <>
      <div className="g-page-head">
        <h1><FolderOpen size={22} /> Logiciels à télécharger</h1>
        <p>Les fichiers d&#39;installation officiels du CeFoPExD, signés par le centre. Les mêmes fichiers sont proposés au public sur la page <Link href="/logiciels" target="_blank">Logiciels <ExternalLink size={12} /></Link>.</p>
      </div>
      {LOGICIELS.map((l) => {
        const p = pubs[l.id];
        return (
          <section key={l.id} className="g-card g-logiciel">
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={l.icone} alt="" width={48} height={48} />
              <div>
                <h2>{l.nom}</h2>
                <small>{l.slogan}{p ? ` · version ${p.version} du ${new Date(p.date).toLocaleDateString("fr-FR", { dateStyle: "long" })}` : ""}</small>
              </div>
              <Link href={l.web} className="btn-hero-ghost btn-sm">Ouvrir dans le navigateur</Link>
            </header>
            {!p || !p.fichiers.length ? <p className="g-empty">{l.fichiers.length ? "Aucun fichier publié pour le moment." : "S'installe depuis le navigateur : menu du navigateur → « Installer l'application » ou « Sur l'écran d'accueil »."}</p> : (
              <table className="g-table">
                <thead><tr><th>Système</th><th>Fichier</th><th>Taille</th><th /></tr></thead>
                <tbody>
                  {p.fichiers.map((x) => (
                    <tr key={x.fichier.libelle}>
                      <td><strong>{PLATEFORMES[x.fichier.plateforme]}</strong><br /><small className="g-muted">{x.fichier.libelle}</small></td>
                      <td><small>{decodeURIComponent(x.url.split("/").pop() ?? "")}</small><br /><small className="g-muted">{x.fichier.aide}</small></td>
                      <td>{taille(x.taille)}</td>
                      <td><a href={`/telecharger?l=${l.id}&f=${l.fichiers.indexOf(x.fichier)}`} className="btn-hero-primary btn-sm" rel="nofollow"><Download size={14} /> Télécharger</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
      <p className="field-hint">Toutes les versions publiées : <a href={`https://github.com/${DEPOT}/releases`} target="_blank" rel="noreferrer">historique des versions</a>. Les téléchargements sont comptés dans les statistiques.</p>
    </>
  );
}
