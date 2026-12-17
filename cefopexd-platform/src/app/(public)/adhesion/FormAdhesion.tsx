"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle, Briefcase, CheckCircle, GraduationCap, Handshake, Mail, Mic, Presentation, ShieldCheck, Ticket, User, Users,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { GoogleLogo } from "@/components/auth/GoogleButton";
import { CATEGORIES_ADHESION, INTERETS_ADHESION } from "@/lib/roles";
import { COOKIE_ADHESION } from "@/lib/adhesion";
import { adhererConnecte, adhererParEmail } from "./actions";

const ICONES: Record<string, LucideIcon> = {
  briefcase: Briefcase, presentation: Presentation, mic: Mic, handshake: Handshake,
  ticket: Ticket, "graduation-cap": GraduationCap, users: Users, user: User,
};

const EXEMPLES: Record<string, string> = {
  personnel: "Ex. : Secrétaire, comptable, agent d'accueil…",
  professeur: "Ex. : Professeur d'informatique, formateur en électricité…",
  intervenant: "Ex. : Ingénieur, conférencier en énergie solaire…",
  partenaire: "Ex. : Responsable RH, directeur d'entreprise…",
  participant: "Ex. : Étudiant à l'université, entrepreneur, curieux…",
  ancien: "Ex. : Technicien, promotion 2024 en mécatronique…",
  parent: "Ex. : Parent de Kossi (Informatique)…",
  autre: "Ce que vous faites ou ce qui vous amène",
};

type Etat = { erreur?: string; ok?: string };
type Props = {
  connecte: boolean;
  defauts?: { nom?: string | null; prenom?: string | null; telephone?: string | null; email?: string | null };
};

/* =============================================
   FORMULAIRE D'ADHÉSION EN 3 ÉTAPES
   1. Profil  2. Identité et activité  3. Création de l'accès (Google ou e-mail)
   ============================================= */
export default function FormAdhesion({ connecte, defauts }: Props) {
  const [categorie, setCategorie] = useState("");
  const [methode, setMethode] = useState<"google" | "email">("google");
  const [erreurLocale, setErreurLocale] = useState("");
  const [redirection, setRedirection] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [etat, formAction, pending] = useActionState<Etat, FormData>(connecte ? adhererConnecte : adhererParEmail, {});

  const choisie = CATEGORIES_ADHESION.find((c) => c.value === categorie);
  const accesAConfirmer = categorie === "personnel" || categorie === "professeur";

  /* Google : on garde l'adhésion dans un cookie, puis on part chez Google */
  const surEnvoi = async (e: FormEvent<HTMLFormElement>) => {
    setErreurLocale("");
    if (!categorie) {
      e.preventDefault();
      setErreurLocale("Choisissez d'abord votre profil (étape 1).");
      return;
    }
    if (connecte || methode === "email") return; // l'action serveur prend le relais
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (fd.get("cgu") !== "on") {
      setErreurLocale("Acceptez les conditions d'utilisation pour continuer.");
      return;
    }
    const adhesion = {
      nom: String(fd.get("nom") ?? ""), prenom: String(fd.get("prenom") ?? ""),
      categorie, fonction: String(fd.get("fonction") ?? ""), organisation: String(fd.get("organisation") ?? ""),
      telephone: String(fd.get("telephone") ?? ""), interets: fd.getAll("interets").map(String),
      motif: String(fd.get("motif") ?? "").slice(0, 600),
    };
    document.cookie = `${COOKIE_ADHESION}=${encodeURIComponent(JSON.stringify(adhesion))}; path=/; max-age=3600; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    setRedirection(true);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/mon-espace?bienvenue=membre")}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setErreurLocale("La connexion à Google a échoué. Réessayez dans un instant.");
      setRedirection(false);
    }
  };

  if (etat.ok) {
    return (
      <div className="adh-fini" role="status">
        <span className="adh-fini-ico"><Mail size={30} /></span>
        <h2>Vérifiez votre boîte e-mail</h2>
        <p>{etat.ok}</p>
        <Link href="/" className="btn-hero-ghost btn-sm">Retour à l&#39;accueil</Link>
      </div>
    );
  }

  const erreur = erreurLocale || etat.erreur;
  return (
    <form ref={form} action={formAction} onSubmit={surEnvoi} className="adh-form" noValidate={false}>
      {/* ---------- Étape 1 ---------- */}
      <section className="adh-step">
        <h2 className="adh-step-title"><span>1</span> Vous êtes…</h2>
        <div className="adh-cats" role="radiogroup" aria-label="Votre profil">
          {CATEGORIES_ADHESION.map((c) => {
            const Ico = ICONES[c.icone] ?? User;
            return (
              <label key={c.value} className={`adh-cat ${categorie === c.value ? "is-active" : ""}`}>
                <input type="radio" name="categorie" value={c.value} checked={categorie === c.value} onChange={() => setCategorie(c.value)} required />
                <span className="adh-cat-ico"><Ico size={20} /></span>
                <strong>{c.label}</strong>
                <small>{c.aide}</small>
              </label>
            );
          })}
        </div>
        {categorie && (accesAConfirmer ? (
          <p className="adh-note"><ShieldCheck size={16} /> <span><b>Validation par le Directeur Général.</b> Votre espace est ouvert tout de suite ; votre accès « {choisie?.label} » (rubriques de gestion, classes) est activé après vérification par le DG.</span></p>
        ) : (
          <p className="adh-note is-rapide"><ShieldCheck size={16} /> <span><b>Validation rapide.</b> Votre espace est ouvert tout de suite ; le secrétariat du centre vérifie votre profil.</span></p>
        ))}
      </section>

      {/* ---------- Étape 2 ---------- */}
      <section className="adh-step">
        <h2 className="adh-step-title"><span>2</span> Votre identité et votre activité</h2>
        <div className="form-grid">
          <label className="field"><span>Prénom(s)<em> *</em></span><input name="prenom" required minLength={2} autoComplete="given-name" defaultValue={defauts?.prenom ?? ""} /></label>
          <label className="field"><span>Nom<em> *</em></span><input name="nom" required minLength={2} autoComplete="family-name" defaultValue={defauts?.nom ?? ""} /></label>
          <label className="field field-full"><span>Statut / activité<em> *</em></span>
            <input name="fonction" required minLength={2} maxLength={120} placeholder={EXEMPLES[categorie] ?? EXEMPLES.autre} />
          </label>
          <label className="field"><span>Structure / établissement</span><input name="organisation" maxLength={160} placeholder="Facultatif" autoComplete="organization" /></label>
          <label className="field"><span>Téléphone</span><input name="telephone" type="tel" placeholder="+228 …" autoComplete="tel" defaultValue={defauts?.telephone ?? ""} /></label>
        </div>
        <fieldset className="adh-interets">
          <legend>Ce qui vous intéresse</legend>
          {INTERETS_ADHESION.map((i) => (
            <label key={i.value} className="adh-chip"><input type="checkbox" name="interets" value={i.value} /><span>{i.label}</span></label>
          ))}
        </fieldset>
        <label className="field"><span>Ce qui vous amène (facultatif)</span>
          <textarea name="motif" rows={3} maxLength={600} placeholder="Ex. : intervenir au colloque sur l'énergie, suivre les cours en ligne, proposer un partenariat…" />
        </label>
      </section>

      {/* ---------- Étape 3 ---------- */}
      {connecte ? (
        <section className="adh-step">
          <h2 className="adh-step-title"><span>3</span> Votre compte</h2>
          <p className="field-hint">Vous êtes connecté(e){defauts?.email ? ` avec ${defauts.email}` : ""}. Votre espace membre sera activé immédiatement.</p>
          <label className="g-check adh-cgu"><input type="checkbox" required /><span>Je certifie que les informations fournies sont exactes.</span></label>
          {erreur && <div className="form-error" role="alert"><AlertCircle size={18} /><span>{erreur}</span></div>}
          <button type="submit" className="btn-hero-primary form-submit" disabled={pending}>
            {pending ? "Activation…" : <><CheckCircle size={18} /> Activer mon espace membre</>}
          </button>
        </section>
      ) : (
        <section className="adh-step">
          <h2 className="adh-step-title"><span>3</span> Créez votre accès</h2>
          <div className="adh-methodes" role="tablist">
            <button type="button" role="tab" aria-selected={methode === "google"} className={methode === "google" ? "is-active" : ""} onClick={() => setMethode("google")}>
              <GoogleLogo /> Avec Google
            </button>
            <button type="button" role="tab" aria-selected={methode === "email"} className={methode === "email" ? "is-active" : ""} onClick={() => setMethode("email")}>
              <Mail size={18} /> Avec mon e-mail
            </button>
          </div>
          {methode === "google" ? (
            <p className="field-hint">Le plus simple : aucun mot de passe à retenir. Vous choisirez votre compte Google à l&#39;étape suivante.</p>
          ) : (
            <div className="form-grid">
              <label className="field field-full"><span>Adresse e-mail<em> *</em></span><input name="email" type="email" required autoComplete="email" /></label>
              <label className="field"><span>Mot de passe<em> *</em></span><input name="mot_de_passe" type="password" required minLength={8} autoComplete="new-password" /><small className="field-hint">8 caractères minimum</small></label>
              <label className="field"><span>Confirmation<em> *</em></span><input name="confirmation" type="password" required minLength={8} autoComplete="new-password" /></label>
              <input type="text" name="site_web" tabIndex={-1} autoComplete="off" className="adh-piege" aria-hidden />
            </div>
          )}
          <label className="g-check adh-cgu"><input type="checkbox" required /><span>Je certifie que les informations fournies sont exactes.</span></label>
          <label className="g-check adh-cgu">
            <input type="checkbox" name="cgu" required />
            <span>J&#39;accepte les <Link href="/conditions-utilisation" target="_blank">conditions d&#39;utilisation</Link> et la <Link href="/confidentialite" target="_blank">politique de confidentialité</Link>.</span>
          </label>
          {erreur && <div className="form-error" role="alert"><AlertCircle size={18} /><span>{erreur}</span></div>}
          {methode === "google" ? (
            <button type="submit" className="google-btn adh-submit" disabled={redirection}>
              <GoogleLogo /> {redirection ? "Redirection vers Google…" : "Créer mon espace avec Google"}
            </button>
          ) : (
            <button type="submit" className="btn-hero-primary form-submit adh-submit" disabled={pending}>
              {pending ? "Création du compte…" : <><Mail size={18} /> Créer mon espace</>}
            </button>
          )}
          <p className="adh-deja">Déjà un compte ? <Link href="/connexion?next=/adhesion">Se connecter</Link></p>
        </section>
      )}
    </form>
  );
}
