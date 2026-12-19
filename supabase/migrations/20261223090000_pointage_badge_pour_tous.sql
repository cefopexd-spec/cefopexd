-- =============================================================
-- POINTAGE PAR BADGE (borne) POUR TOUS
-- La borne qui scanne la carte d'un membre suit maintenant les mêmes
-- règles que le pointage avec son téléphone :
-- * apprenant, pré-inscrit ou inscrit sans dossier : dossier provisoire ;
-- * personnel et direction (y compris l'accès « principal ») : pointent.
-- =============================================================

-- Dossier apprenant d'un compte donné (créé provisoirement si besoin)
CREATE OR REPLACE FUNCTION public.dossier_pointage_de(p_uid UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID;
  v_role TEXT;
  v_fil UUID;
  i public.inscriptions%ROWTYPE;
  p public.profils%ROWTYPE;
BEGIN
  IF p_uid IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.profils WHERE id = p_uid;
  IF p.id IS NULL THEN RETURN NULL; END IF;
  v_role := CASE WHEN p.statut = 'valide' THEN p.role END;
  -- 1. Dossier déjà relié au compte
  SELECT id INTO v_id FROM public.apprenants
  WHERE profil_id = p_uid AND statut IN ('actif', 'suspendu')
  ORDER BY (statut = 'actif') DESC, created_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  -- 2. Dossier créé depuis son inscription mais pas encore relié au compte
  SELECT a.id INTO v_id FROM public.inscriptions x JOIN public.apprenants a ON a.id = x.apprenant_id
  WHERE x.user_id = p_uid AND a.statut IN ('actif', 'suspendu') ORDER BY x.created_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.apprenants SET profil_id = p_uid WHERE id = v_id AND profil_id IS NULL;
    RETURN v_id;
  END IF;
  -- 3. Pré-inscrit / inscrit (ou rôle apprenant) sans dossier : dossier provisoire
  SELECT * INTO i FROM public.inscriptions
  WHERE user_id = p_uid AND statut <> 'refuse' AND COALESCE(type_demandeur, 'etudiant') <> 'parent'
  ORDER BY created_at DESC LIMIT 1;
  IF i.id IS NULL AND COALESCE(v_role, '') NOT IN ('apprenant', 'candidat') THEN RETURN NULL; END IF;
  IF i.id IS NOT NULL THEN
    SELECT id INTO v_fil FROM public.filieres
    WHERE slug = i.dossier ->> 'filiere_slug' OR lower(nom) = lower(i.filiere) LIMIT 1;
  END IF;
  INSERT INTO public.apprenants (profil_id, inscription_id, nom, prenom, telephone, email, date_naissance, lieu_naissance, filiere_id, niveau_etude, provisoire)
  VALUES (
    p_uid, i.id,
    COALESCE(NULLIF(trim(i.nom), ''), NULLIF(trim(p.nom), ''), p.pseudo),
    COALESCE(NULLIF(trim(i.prenom), ''), NULLIF(trim(p.prenom), ''), ''),
    COALESCE(i.telephone, p.telephone), COALESCE(i.email, p.email),
    COALESCE(i.date_naissance, p.date_naissance), COALESCE(i.lieu_naissance, p.lieu_naissance),
    v_fil, i.niveau_etude, TRUE)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.dossier_pointage_de(UUID) FROM PUBLIC, anon, authenticated;

-- Le pointage par téléphone utilise la même règle
CREATE OR REPLACE FUNCTION public.dossier_pointage_apprenant() RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.mon_role() IS NULL THEN RETURN NULL; END IF;
  RETURN public.dossier_pointage_de(auth.uid());
END $$;
REVOKE EXECUTE ON FUNCTION public.dossier_pointage_apprenant() FROM PUBLIC, anon, authenticated;

-- Membre du personnel ou de la direction (compte validé)
CREATE OR REPLACE FUNCTION public.est_personnel_pointage(p_uid UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profils WHERE id = p_uid AND statut = 'valide'
    AND role IN ('dg', 'fondateur', 'principal', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster'))
$$;
REVOKE EXECUTE ON FUNCTION public.est_personnel_pointage(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pointer_badge(p_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_type TEXT := split_part(p_code, '.', 2);
  v_id UUID;
  v_profil UUID;
  v_apprenant UUID;
BEGIN
  IF NOT public.peut_afficher_borne() THEN
    RAISE EXCEPTION 'Accès refusé.';
  END IF;
  BEGIN
    v_id := split_part(p_code, '.', 3)::UUID;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Badge non reconnu.';
  END;
  IF split_part(p_code, '.', 1) <> 'CFX1' OR v_type NOT IN ('P', 'A')
     OR split_part(p_code, '.', 4) <> public.signature_pointage('badge:' || v_type || ':' || v_id) THEN
    RAISE EXCEPTION 'Badge non reconnu ou falsifié.';
  END IF;
  IF v_type = 'A' THEN
    SELECT profil_id INTO v_profil FROM public.apprenants WHERE id = v_id AND statut IN ('actif', 'suspendu');
    IF NOT FOUND THEN RAISE EXCEPTION 'Apprenant introuvable : son dossier a été retiré.'; END IF;
    RETURN public.enregistrer_pointage(v_profil, v_id, 'badge', NULL, NULL, 'Borne');
  END IF;
  IF public.est_personnel_pointage(v_id) THEN
    RETURN public.enregistrer_pointage(v_id, NULL, 'badge', NULL, NULL, 'Borne');
  END IF;
  v_apprenant := public.dossier_pointage_de(v_id);
  IF v_apprenant IS NULL THEN
    RAISE EXCEPTION 'Ce badge ne correspond à aucun membre : ni personnel, ni apprenant, ni pré-inscription.';
  END IF;
  RETURN public.enregistrer_pointage(v_id, v_apprenant, 'badge', NULL, NULL, 'Borne');
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_badge(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.pointer_badge_differe(p_id UUID, p_code TEXT, p_moment TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_type TEXT := split_part(p_code, '.', 2);
  v_id UUID;
  v_profil UUID;
  v_apprenant UUID;
  v_res JSONB;
  v_proprio UUID;
BEGIN
  IF NOT public.peut_afficher_borne() THEN
    RAISE EXCEPTION 'Accès refusé.';
  END IF;
  -- Déjà reçu (renvoi après une coupure) : même réponse, pas de doublon
  SELECT profil_id, resultat INTO v_proprio, v_res FROM public.pointages_differes WHERE id = p_id;
  IF FOUND THEN
    RETURN v_res || jsonb_build_object('renvoi', TRUE);
  END IF;
  IF p_moment > now() + INTERVAL '10 minutes' THEN
    RAISE EXCEPTION 'L''heure de la borne est en avance : corrigez la date et l''heure de l''appareil.';
  END IF;
  IF p_moment < now() - INTERVAL '7 days' THEN
    RAISE EXCEPTION 'Passage de plus de 7 jours : saisissez-le à la main dans le tableau du pointage.';
  END IF;
  BEGIN
    v_id := split_part(p_code, '.', 3)::UUID;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Badge non reconnu.';
  END;
  IF split_part(p_code, '.', 1) <> 'CFX1' OR v_type NOT IN ('P', 'A')
     OR split_part(p_code, '.', 4) <> public.signature_pointage('badge:' || v_type || ':' || v_id) THEN
    RAISE EXCEPTION 'Badge non reconnu ou falsifié.';
  END IF;

  IF v_type = 'A' THEN
    SELECT profil_id INTO v_profil FROM public.apprenants WHERE id = v_id AND statut IN ('actif', 'suspendu');
    IF NOT FOUND THEN RAISE EXCEPTION 'Apprenant introuvable : son dossier a été retiré.'; END IF;
    v_apprenant := v_id;
  ELSIF public.est_personnel_pointage(v_id) THEN
    v_profil := v_id;
  ELSE
    v_profil := v_id;
    v_apprenant := public.dossier_pointage_de(v_id);
    IF v_apprenant IS NULL THEN
      RAISE EXCEPTION 'Ce badge ne correspond à aucun membre : ni personnel, ni apprenant, ni pré-inscription.';
    END IF;
  END IF;

  v_res := public.enregistrer_pointage_differe(v_profil, v_apprenant, 'badge', p_moment, NULL, NULL, 'Borne hors ligne');
  INSERT INTO public.pointages_differes (id, profil_id, moment, resultat) VALUES (p_id, auth.uid(), p_moment, v_res);
  RETURN v_res;
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_badge_differe(UUID, TEXT, TIMESTAMPTZ) TO authenticated;
