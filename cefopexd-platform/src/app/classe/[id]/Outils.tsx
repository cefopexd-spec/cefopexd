"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardList, Copy, Download, Loader2, Mail, MessageSquareText, QrCode, Share2, Upload } from "lucide-react";
import { envoyerFichier } from "@/lib/envoi-fichier";
import { enregistrerSupport } from "../actions";

/* Partager le lien d'une session : réseaux sociaux (feuille de partage du téléphone ou de l'ordinateur),
   e-mail, SMS, texte d'invitation complet à coller, QR code à afficher ou imprimer */
export function PartagerLien({ chemin, titre, infos, code, compact = false }: { chemin: string; titre: string; infos?: string; code?: string; compact?: boolean }) {
  const [copie, setCopie] = useState<"" | "lien" | "texte">("");
  const [qr, setQr] = useState("");
  const url = () => `${window.location.origin}${chemin}`;
  const texte = () => [`Vous êtes invité(e) à « ${titre} » sur CeFoPExD Visio, la visioconférence du CeFoPExD.`, infos, code ? `Code : ${code}` : "", `Rejoindre : ${url()}`].filter(Boolean).join("\n");
  const copier = async (quoi: "lien" | "texte") => {
    await navigator.clipboard?.writeText(quoi === "lien" ? url() : texte()).catch(() => {});
    setCopie(quoi);
    window.setTimeout(() => setCopie(""), 2000);
  };
  const partager = () => {
    if (navigator.share) navigator.share({ title: titre, text: texte(), url: url() }).catch(() => {});
    else copier("texte");
  };
  const afficherQr = async () => {
    if (qr) { setQr(""); return; }
    const QRCode = (await import("qrcode")).default;
    setQr(await QRCode.toDataURL(url(), { margin: 1, width: 520, errorCorrectionLevel: "M", color: { dark: "#050B47", light: "#ffffff" } }));
  };
  const sujet = encodeURIComponent(`Invitation CeFoPExD Visio : ${titre}`);
  return (
    <div className="cv-partage">
      <div className="cv-share">
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => copier("lien")}>{copie === "lien" ? <Check size={15} /> : <Copy size={15} />} {copie === "lien" ? "Lien copié" : "Copier le lien"}</button>
        <button type="button" className="btn-hero-ghost btn-sm" onClick={partager}><Share2 size={15} /> Réseaux sociaux et applications</button>
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => { window.location.href = `mailto:?subject=${sujet}&body=${encodeURIComponent(texte())}`; }}><Mail size={15} /> E-mail</button>
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => { window.location.href = `sms:?&body=${encodeURIComponent(texte())}`; }}><MessageSquareText size={15} /> SMS</button>
        <button type="button" className="btn-hero-ghost btn-sm" onClick={() => copier("texte")}>{copie === "texte" ? <Check size={15} /> : <ClipboardList size={15} />} {copie === "texte" ? "Invitation copiée" : "Copier l'invitation complète"}</button>
        <button type="button" className="btn-hero-ghost btn-sm" onClick={afficherQr}><QrCode size={15} /> {qr ? "Masquer le QR code" : "QR code"}</button>
      </div>
      {!compact && <p className="cv-partage-aide">« Réseaux sociaux et applications » ouvre la liste des applications de votre appareil. L&#39;invitation copiée se colle dans CeFoPExD Chat, une publication ou un groupe.</p>}
      {qr && (
        <div className="cv-partage-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR code pour rejoindre ${titre}`} width={220} height={220} />
          <a href={qr} download={`CeFoPExD-Visio-${code ?? "lien"}.png`} className="btn-hero-ghost btn-sm"><Download size={15} /> Télécharger le QR code</a>
        </div>
      )}
    </div>
  );
}

/* Dépôt de supports de cours par l'animateur */
export function DeposerSupport({ session }: { session: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progres, setProgres] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  const envoyer = async (liste: FileList | null) => {
    if (!liste?.length) return;
    setErreur("");
    try {
      for (const f of Array.from(liste)) {
        setProgres(0);
        const fichier = await envoyerFichier(f, "session", session, setProgres);
        const r = await enregistrerSupport(session, fichier);
        if (r.erreur) throw new Error(r.erreur);
      }
      router.refresh();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setProgres(null);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="cv-upload">
      <input ref={input} type="file" multiple hidden onChange={(e) => envoyer(e.target.files)} />
      <button type="button" className="btn-hero-primary btn-sm" onClick={() => input.current?.click()} disabled={progres !== null}>
        {progres !== null ? <><Loader2 size={15} className="spin" /> Envoi… {progres}%</> : <><Upload size={15} /> Ajouter des supports (PDF, diaporamas, vidéos…)</>}
      </button>
      {erreur && <p className="form-error" role="alert">{erreur}</p>}
    </div>
  );
}
