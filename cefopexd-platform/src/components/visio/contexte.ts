"use client";

import { createContext, useContext } from "react";
import type { Participant } from "livekit-client";

/* =============================================
   CeFoPExD Visio — ÉTAT PARTAGÉ DE LA SALLE
   ============================================= */
export const attr = (p: Participant | undefined, k: string) => p?.attributes?.[k] ?? "";
export const estCamera = (p?: Participant) => attr(p, "role") === "camera" || /^camera-\d$/.test(p?.identity ?? "");
export const estStudio = (p?: Participant) => (p?.identity ?? "").startsWith("studio-");
export const estAnimateur = (p?: Participant) => attr(p, "role") === "animateur";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* État de la salle diffusé par le serveur (métadonnées de la salle) */
export type MetaSalle = { affichage?: { disposition: Disposition; bande: Bande; taille: Taille } | null; enregistreurs?: string[]; projecteur?: string | null; mode?: "reunion" | "conference"; chat?: boolean; attente?: boolean; ecranTous?: boolean };

/* Messages échangés sur le canal « cefolive » */
export type Paquet =
  | { t: "msg"; id: string; texte: string; a?: string; aNom?: string; ts: number }
  | { t: "suppr"; id: string }
  | { t: "annonce"; texte: string }
  | { t: "demande"; quoi: "micro" | "camera" }
  | { t: "documents" };

export type Message = { id: string; texte: string; de: string; deNom: string; deRole: string; a?: string; aNom?: string; ts: number; mien: boolean };

export type Disposition = "galerie" | "intervenant";
export type Bande = "bas" | "haut" | "gauche" | "droite";
export type Taille = "petite" | "moyenne" | "grande";

export type CtxSalle = {
  session: string;
  titre: string;
  code?: string;
  animateur: boolean;
  moi: string;
  meta: MetaSalle;
  epingle: string | null;
  epingler: (identite: string | null) => void;
  moderer: (action: string, identite?: string, extra?: Record<string, string>) => Promise<boolean>;
  notifier: (texte: string) => void;
  envoyer: (p: Paquet, destinataires?: string[]) => Promise<boolean>;
  ecrirePrive: (p: Participant) => void;
  ouvrirMenu: (x: number, y: number, p: Participant) => void;
  peutPresenter: boolean;
  presenterFichier: (fichier: Blob, nom: string) => Promise<void>;
};

export const Contexte = createContext<CtxSalle | null>(null);
export function useSalle() {
  const c = useContext(Contexte);
  if (!c) throw new Error("Contexte de salle absent");
  return c;
}
