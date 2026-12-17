-- =============================================
-- CeFoPExD Live : programmation complète des liens
-- - thème, lieu, durée de 5 min à 24 h
-- - même lien répété sur des jours de la semaine jusqu'à une date
-- - nouveaux publics : administration, apprenants
-- - invités externes (sans compte) : prénom, nom, e-mail ou téléphone
-- - mot de passe facultatif d'une réunion publique (table séparée, jamais lisible par le public)
-- =============================================

ALTER TABLE public.sessions_live
  ADD COLUMN IF NOT EXISTS theme TEXT,
  ADD COLUMN IF NOT EXISTS lieu TEXT,
  ADD COLUMN IF NOT EXISTS jours_semaine SMALLINT[] NOT NULL DEFAULT '{}',   -- 1 = lundi … 7 = dimanche
  ADD COLUMN IF NOT EXISTS repetition_fin DATE,
  ADD COLUMN IF NOT EXISTS invites_coordonnees BOOLEAN NOT NULL DEFAULT TRUE, -- invités : e-mail ou téléphone exigé
  ADD COLUMN IF NOT EXISTS protege BOOLEAN NOT NULL DEFAULT FALSE,           -- un mot de passe est demandé
  ADD COLUMN IF NOT EXISTS publics TEXT[] NOT NULL DEFAULT '{}';             -- publics cochés : prévenus (et seuls admis si accès « selection »)

ALTER TABLE public.sessions_live DROP CONSTRAINT IF EXISTS sessions_live_publics_check;
ALTER TABLE public.sessions_live ADD CONSTRAINT sessions_live_publics_check
  CHECK (publics <@ ARRAY['apprenants', 'professeurs', 'personnel', 'administration']::TEXT[]);

ALTER TABLE public.sessions_live DROP CONSTRAINT IF EXISTS sessions_live_duree_min_check;
ALTER TABLE public.sessions_live ADD CONSTRAINT sessions_live_duree_min_check CHECK (duree_min BETWEEN 5 AND 1440);

ALTER TABLE public.sessions_live DROP CONSTRAINT IF EXISTS sessions_live_acces_check;
ALTER TABLE public.sessions_live ADD CONSTRAINT sessions_live_acces_check
  CHECK (acces IN ('filiere', 'personnel', 'administration', 'apprenants', 'membres', 'groupe', 'public', 'invites', 'selection'));

ALTER TABLE public.sessions_live DROP CONSTRAINT IF EXISTS sessions_live_jours_check;
ALTER TABLE public.sessions_live ADD CONSTRAINT sessions_live_jours_check
  CHECK (jours_semaine <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[]);

-- Mot de passe des réunions (lisible seulement par les animateurs)
CREATE TABLE IF NOT EXISTS public.session_secrets (
  session_id UUID PRIMARY KEY REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  mot_de_passe TEXT NOT NULL CHECK (length(mot_de_passe) BETWEEN 4 AND 40)
);
ALTER TABLE public.session_secrets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Secrets session : animateurs" ON public.session_secrets;
CREATE POLICY "Secrets session : animateurs" ON public.session_secrets FOR ALL TO authenticated
  USING (public.acces_session(session_id) = 'animateur' OR public.peut_gerer_classes())
  WITH CHECK (public.acces_session(session_id) = 'animateur' OR public.peut_gerer_classes());

-- Invités externes qui ont rempli le formulaire d'entrée
CREATE TABLE IF NOT EXISTS public.session_invites_externes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  identite TEXT NOT NULL UNIQUE,
  prenom TEXT NOT NULL,
  nom TEXT NOT NULL,
  email TEXT,
  telephone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_invites_externes_idx ON public.session_invites_externes (session_id, created_at DESC);
ALTER TABLE public.session_invites_externes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Invités externes : lecture" ON public.session_invites_externes;
CREATE POLICY "Invités externes : lecture" ON public.session_invites_externes FOR SELECT TO authenticated
  USING (public.acces_session(session_id) = 'animateur' OR public.a_role(ARRAY['dg', 'admin', 'fondateur', 'pedagogique']));

-- Mot de passe correct ? (vrai si la session n'est pas protégée)
CREATE OR REPLACE FUNCTION public.verifier_mot_de_passe_session(p_session UUID, p_mot TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT s.protege OR EXISTS (
    SELECT 1 FROM public.session_secrets x WHERE x.session_id = s.id AND x.mot_de_passe = coalesce(p_mot, ''))
  FROM public.sessions_live s WHERE s.id = p_session
$$;
REVOKE ALL ON FUNCTION public.verifier_mot_de_passe_session(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verifier_mot_de_passe_session(UUID, TEXT) TO anon, authenticated;

-- Un invité sans compte remplit le formulaire : on l'enregistre et on lui donne une identité de salle
CREATE OR REPLACE FUNCTION public.enregistrer_invite_externe(
  p_session UUID, p_prenom TEXT, p_nom TEXT, p_email TEXT, p_telephone TEXT
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.sessions_live;
  v_identite TEXT := 'invite-' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 12);
  v_email TEXT := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel TEXT := nullif(regexp_replace(coalesce(p_telephone, ''), '[^0-9+]', '', 'g'), '');
BEGIN
  SELECT * INTO s FROM public.sessions_live WHERE id = p_session;
  IF NOT FOUND OR s.acces <> 'public' OR s.statut = 'annulee' THEN
    RAISE EXCEPTION 'Cette réunion n''accepte pas d''invités sans compte.';
  END IF;
  IF length(trim(coalesce(p_prenom, ''))) < 1 OR length(trim(coalesce(p_nom, ''))) < 1 THEN
    RAISE EXCEPTION 'Indiquez votre prénom et votre nom.';
  END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Adresse e-mail invalide.';
  END IF;
  IF v_tel IS NOT NULL AND length(v_tel) < 8 THEN
    RAISE EXCEPTION 'Numéro de téléphone invalide.';
  END IF;
  IF s.invites_coordonnees AND v_email IS NULL AND v_tel IS NULL THEN
    RAISE EXCEPTION 'Indiquez votre e-mail ou votre numéro de téléphone.';
  END IF;
  INSERT INTO public.session_invites_externes (session_id, identite, prenom, nom, email, telephone)
  VALUES (s.id, v_identite, left(trim(p_prenom), 60), left(trim(p_nom), 60), left(v_email, 160), left(v_tel, 25));
  RETURN v_identite;
END $$;
REVOKE ALL ON FUNCTION public.enregistrer_invite_externe(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enregistrer_invite_externe(UUID, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Une personne fait-elle partie des publics cochés ?
CREATE OR REPLACE FUNCTION public.dans_publics(p_publics TEXT[], p_profil UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profils p WHERE p.id = p_profil AND p.statut = 'valide' AND (
      ('professeurs' = ANY (p_publics) AND p.role = 'professeur')
      OR ('personnel' = ANY (p_publics) AND p.role IN ('dg', 'fondateur', 'principal', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster'))
      OR ('administration' = ANY (p_publics) AND p.role IN ('dg', 'fondateur', 'principal', 'admin', 'secretaire', 'pedagogique', 'comptable', 'webmaster'))
      OR ('apprenants' = ANY (p_publics) AND (p.role = 'apprenant'
            OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = p.id AND a.statut = 'actif')))))
$$;
REVOKE ALL ON FUNCTION public.dans_publics(TEXT[], UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dans_publics(TEXT[], UUID) TO authenticated;

-- Les publics cochés sont prévenus dans leur espace (notification), en plus des règles habituelles
CREATE OR REPLACE FUNCTION public.notifier_session_publics() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.type = 'direct' OR NEW.statut = 'annulee' OR cardinality(NEW.publics) = 0 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.publics <@ OLD.publics THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (destinataire_id, titre, message, lien)
  SELECT p.id,
    CASE NEW.type WHEN 'cours' THEN 'Cours en ligne : ' WHEN 'reunion' THEN 'Réunion CeFoPExD Live : ' ELSE 'Conférence en direct : ' END || NEW.titre,
    'Le ' || to_char(NEW.debut AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY à HH24:MI') || ' (heure de Lomé)' || coalesce(' · ' || NEW.theme, ''),
    '/visio/rejoindre?code=' || NEW.code
  FROM public.profils p
  WHERE p.id <> NEW.animateur_id AND public.dans_publics(NEW.publics, p.id)
    AND (TG_OP = 'INSERT' OR NOT public.dans_publics(OLD.publics, p.id))
    AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.destinataire_id = p.id AND n.lien = '/classe/' || NEW.id AND n.created_at > now() - interval '1 minute');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sessions_live_notifier_publics ON public.sessions_live;
CREATE TRIGGER sessions_live_notifier_publics AFTER INSERT OR UPDATE OF publics ON public.sessions_live
  FOR EACH ROW EXECUTE FUNCTION public.notifier_session_publics();

-- Accès : nouveaux publics « administration », « apprenants » et « selection » (publics cochés)
CREATE OR REPLACE FUNCTION public.acces_session(p_session UUID) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.sessions_live;
  v_role TEXT := public.mon_role();
  v_ok BOOLEAN := FALSE;
BEGIN
  SELECT * INTO s FROM public.sessions_live WHERE id = p_session;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF auth.uid() IS NOT NULL AND (s.animateur_id = auth.uid() OR public.a_role(ARRAY['dg', 'admin'])
     OR EXISTS (SELECT 1 FROM public.session_participants sp WHERE sp.session_id = s.id AND sp.profil_id = auth.uid() AND sp.role = 'coanimateur')) THEN
    RETURN 'animateur';
  END IF;
  IF s.statut = 'annulee' THEN RETURN NULL; END IF;
  IF s.acces = 'public' THEN
    v_ok := TRUE;
  ELSIF auth.uid() IS NULL OR v_role IS NULL THEN
    RETURN NULL;
  ELSIF EXISTS (SELECT 1 FROM public.session_participants sp WHERE sp.session_id = s.id AND sp.profil_id = auth.uid()) THEN
    v_ok := TRUE;
  ELSIF s.acces = 'membres' THEN
    v_ok := TRUE;
  ELSIF s.acces = 'personnel' THEN
    v_ok := public.est_personnel();
  ELSIF s.acces = 'administration' THEN
    v_ok := public.a_role(ARRAY['fondateur', 'dg', 'admin', 'secretaire', 'pedagogique', 'webmaster']);
  ELSIF s.acces = 'apprenants' THEN
    v_ok := public.est_personnel()
      OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = auth.uid() AND a.statut = 'actif');
  ELSIF s.acces = 'selection' THEN
    v_ok := public.dans_publics(s.publics, auth.uid());
  ELSIF s.acces = 'groupe' THEN
    v_ok := public.est_membre(s.conversation_id);
  ELSIF s.acces = 'filiere' THEN
    v_ok := public.a_role(ARRAY['fondateur', 'pedagogique', 'secretaire'])
      OR EXISTS (SELECT 1 FROM public.professeurs pr JOIN public.professeur_matieres pm ON pm.professeur_id = pr.id
                 JOIN public.matieres m ON m.id = pm.matiere_id WHERE pr.profil_id = auth.uid() AND m.filiere_id = s.filiere_id)
      OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = auth.uid() AND a.filiere_id = s.filiere_id AND a.statut = 'actif')
      OR public.a_cle_pour(s.id);
  END IF;
  IF v_ok AND s.cle_requise AND NOT public.est_personnel() AND NOT public.a_cle_pour(s.id)
     AND NOT EXISTS (SELECT 1 FROM public.session_participants sp WHERE sp.session_id = s.id AND sp.profil_id = auth.uid()) THEN
    RETURN 'cle';
  END IF;
  RETURN CASE WHEN v_ok THEN 'participant' ELSE NULL END;
END $$;
GRANT EXECUTE ON FUNCTION public.acces_session(UUID) TO authenticated, anon;
