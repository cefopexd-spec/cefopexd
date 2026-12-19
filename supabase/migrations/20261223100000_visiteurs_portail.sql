-- =============================================================
-- CONTRÔLE DES VISITEURS AU PORTAIL
-- Le visiteur scanne l'affiche du portail avec l'appareil photo de son
-- téléphone (sans compte) : selfie, pièce d'identité recto et verso,
-- quelques informations, et son arrivée est enregistrée. Au départ il
-- scanne de nouveau : la sortie est enregistrée. Un visiteur déjà connu
-- n'a plus qu'à pointer son arrivée et sa sortie.
-- Les écritures publiques passent uniquement par le serveur du site
-- (clé de service) ; le personnel autorisé consulte et gère ici.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.visiteurs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jeton TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL DEFAULT '',
  telephone TEXT,
  piece_type TEXT NOT NULL DEFAULT 'cni',
  piece_numero TEXT,
  provenance TEXT,
  photo_cle TEXT,
  recto_cle TEXT,
  verso_cle TEXT,
  bloque BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  nb_visites INTEGER NOT NULL DEFAULT 0,
  derniere_visite TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visiteurs_tel_idx ON public.visiteurs (telephone);
CREATE INDEX IF NOT EXISTS visiteurs_piece_idx ON public.visiteurs (lower(piece_numero));

CREATE TABLE IF NOT EXISTS public.visites_portail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero SERIAL,
  visiteur_id UUID NOT NULL REFERENCES public.visiteurs (id) ON DELETE CASCADE,
  jour DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Lome')::date,
  arrivee TIMESTAMPTZ NOT NULL DEFAULT now(),
  depart TIMESTAMPTZ,
  motif TEXT,
  personne_visitee TEXT,
  mode_arrivee TEXT NOT NULL DEFAULT 'telephone',   -- telephone (le visiteur) ou agent (le gardien pour lui)
  mode_depart TEXT,                                 -- telephone, agent ou gestion
  agent_arrivee UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  agent_depart UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  appareil TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visites_portail_jour_idx ON public.visites_portail (jour DESC, arrivee DESC);
CREATE INDEX IF NOT EXISTS visites_portail_visiteur_idx ON public.visites_portail (visiteur_id, arrivee DESC);
-- Une seule visite en cours par visiteur
CREATE UNIQUE INDEX IF NOT EXISTS visites_portail_une_en_cours ON public.visites_portail (visiteur_id) WHERE depart IS NULL;

-- Code de l'affiche du portail (renouvelable si l'affiche est emportée)
CREATE TABLE IF NOT EXISTS public.visiteurs_reglages (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  code TEXT NOT NULL DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 18),
  version INTEGER NOT NULL DEFAULT 1,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.visiteurs_reglages (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Compteur de visites du visiteur
CREATE OR REPLACE FUNCTION public.compter_visite() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.visiteurs SET nb_visites = nb_visites + 1, derniere_visite = NEW.arrivee WHERE id = NEW.visiteur_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS compter_visite ON public.visites_portail;
CREATE TRIGGER compter_visite AFTER INSERT ON public.visites_portail FOR EACH ROW EXECUTE FUNCTION public.compter_visite();

-- Qui gère les visiteurs : direction, administration, secrétariat, surveillance, pédagogie
CREATE OR REPLACE FUNCTION public.gere_visiteurs() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'secretaire', 'surveillant', 'pedagogique'])
$$;
GRANT EXECUTE ON FUNCTION public.gere_visiteurs() TO authenticated;

ALTER TABLE public.visiteurs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visites_portail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visiteurs_reglages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Visiteurs : personnel" ON public.visiteurs;
CREATE POLICY "Visiteurs : personnel" ON public.visiteurs FOR ALL TO authenticated
  USING (public.gere_visiteurs()) WITH CHECK (public.gere_visiteurs());
DROP POLICY IF EXISTS "Visites portail : personnel" ON public.visites_portail;
CREATE POLICY "Visites portail : personnel" ON public.visites_portail FOR ALL TO authenticated
  USING (public.gere_visiteurs()) WITH CHECK (public.gere_visiteurs());
DROP POLICY IF EXISTS "Réglages visiteurs : lecture" ON public.visiteurs_reglages;
CREATE POLICY "Réglages visiteurs : lecture" ON public.visiteurs_reglages FOR SELECT TO authenticated USING (public.gere_visiteurs());
DROP POLICY IF EXISTS "Réglages visiteurs : direction" ON public.visiteurs_reglages;
CREATE POLICY "Réglages visiteurs : direction" ON public.visiteurs_reglages FOR UPDATE TO authenticated
  USING (public.a_role(ARRAY['dg', 'admin'])) WITH CHECK (public.a_role(ARRAY['dg', 'admin']));

-- Photos et pièces d'identité : seau privé (lecture par lien temporaire signé côté serveur)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('visiteurs', 'visiteurs', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Tableau du portail en direct
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.visites_portail;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
