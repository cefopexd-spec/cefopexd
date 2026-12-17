-- =============================================================
-- POINTAGE POUR TOUS
-- * Apprenant : un compte au rôle « apprenant » ou « candidat », ou une
--   pré-inscription / inscription en cours, pointe même si le secrétariat
--   n'a pas encore créé son dossier : un dossier provisoire est créé
--   au premier scan (il est complété à la validation de l'inscription).
-- * Personnel et direction (DG, fondateur, accès principal) : pointent
--   avec n'importe quelle affiche ou la borne.
-- =============================================================
ALTER TABLE public.apprenants ADD COLUMN IF NOT EXISTS provisoire BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.dossier_pointage_apprenant() RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID;
  v_role TEXT := public.mon_role();
  v_fil UUID;
  i public.inscriptions%ROWTYPE;
  p public.profils%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL THEN RETURN NULL; END IF;
  -- 1. Dossier déjà relié au compte
  SELECT id INTO v_id FROM public.apprenants
  WHERE profil_id = auth.uid() AND statut IN ('actif', 'suspendu')
  ORDER BY (statut = 'actif') DESC, created_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  -- 2. Dossier créé depuis son inscription mais pas encore relié au compte
  SELECT a.id INTO v_id FROM public.inscriptions x JOIN public.apprenants a ON a.id = x.apprenant_id
  WHERE x.user_id = auth.uid() AND a.statut IN ('actif', 'suspendu') ORDER BY x.created_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.apprenants SET profil_id = auth.uid() WHERE id = v_id AND profil_id IS NULL;
    RETURN v_id;
  END IF;
  -- 3. Pré-inscrit / inscrit (ou rôle apprenant) sans dossier : dossier provisoire
  SELECT * INTO i FROM public.inscriptions
  WHERE user_id = auth.uid() AND statut <> 'refuse' AND COALESCE(type_demandeur, 'etudiant') <> 'parent'
  ORDER BY created_at DESC LIMIT 1;
  IF i.id IS NULL AND v_role NOT IN ('apprenant', 'candidat') THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.profils WHERE id = auth.uid();
  IF i.id IS NOT NULL THEN
    SELECT id INTO v_fil FROM public.filieres
    WHERE slug = i.dossier ->> 'filiere_slug' OR lower(nom) = lower(i.filiere) LIMIT 1;
  END IF;
  INSERT INTO public.apprenants (profil_id, inscription_id, nom, prenom, telephone, email, date_naissance, lieu_naissance, filiere_id, niveau_etude, provisoire)
  VALUES (
    auth.uid(), i.id,
    COALESCE(NULLIF(trim(i.nom), ''), NULLIF(trim(p.nom), ''), p.pseudo),
    COALESCE(NULLIF(trim(i.prenom), ''), NULLIF(trim(p.prenom), ''), ''),
    COALESCE(i.telephone, p.telephone), COALESCE(i.email, p.email),
    COALESCE(i.date_naissance, p.date_naissance), COALESCE(i.lieu_naissance, p.lieu_naissance),
    v_fil, i.niveau_etude, TRUE)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.dossier_pointage_apprenant() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pointer(p_jeton TEXT, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_appareil TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.pointage_reglages;
  v_fenetre BIGINT;
  v_actuelle BIGINT;
  v_apprenant UUID;
  v_role TEXT := public.mon_role();
  v_affiche TEXT;          -- 'P' (personnel) ou 'A' (apprenants) si QR d'affiche
  v_personnel BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Votre compte doit être validé par la direction pour pointer.';
  END IF;
  SELECT * INTO r FROM public.pointage_reglages WHERE id = 1;

  IF p_jeton LIKE 'AFF.%' THEN
    v_affiche := split_part(p_jeton, '.', 2);
    IF NOT r.affiches_actives THEN
      RAISE EXCEPTION 'Les affiches de pointage sont désactivées : scannez le QR code de la borne.';
    END IF;
    IF v_affiche NOT IN ('P', 'A') OR split_part(p_jeton, '.', 3) <> r.version_affiche::TEXT
       OR split_part(p_jeton, '.', 4) <> public.signature_pointage('affiche:' || v_affiche || ':' || r.version_affiche) THEN
      RAISE EXCEPTION 'Cette affiche de pointage n''est plus valable. Utilisez la nouvelle affiche du centre.';
    END IF;
  ELSE
    -- QR code de la borne : valable pendant sa fenêtre et la précédente (marge de scan)
    BEGIN
      v_fenetre := split_part(p_jeton, '.', 1)::BIGINT;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'QR code non reconnu. Scannez le QR code affiché au centre.';
    END;
    v_actuelle := floor(extract(epoch FROM now()) / r.rotation_s);
    IF v_fenetre NOT IN (v_actuelle, v_actuelle - 1, v_actuelle - 2)
       OR split_part(p_jeton, '.', 2) <> public.signature_pointage('borne:' || v_fenetre) THEN
      RAISE EXCEPTION 'QR code expiré. Scannez à nouveau le QR code affiché sur la borne (il change toutes les % secondes).', r.rotation_s;
    END IF;
  END IF;

  -- Contrôle de la position (si activé)
  IF r.geo_actif AND r.latitude IS NOT NULL AND r.longitude IS NOT NULL THEN
    IF p_lat IS NULL OR p_lng IS NULL THEN
      RAISE EXCEPTION 'Autorisez la localisation de votre téléphone : le pointage n''est possible qu''au centre.';
    END IF;
    IF public.distance_m(p_lat, p_lng, r.latitude, r.longitude) > r.rayon_m THEN
      RAISE EXCEPTION 'Vous semblez hors du centre (à % m). Le pointage n''est possible que sur place.',
        round(public.distance_m(p_lat, p_lng, r.latitude, r.longitude));
    END IF;
  END IF;

  -- Toute affiche convient : la personne est reconnue par son compte (personnel, direction ou apprenant)
  v_personnel := public.est_personnel() OR v_role IN ('dg', 'fondateur', 'principal', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster');
  IF v_personnel THEN
    RETURN public.enregistrer_pointage(auth.uid(), NULL, CASE WHEN v_affiche IS NULL THEN 'qr' ELSE 'qr' END, p_lat, p_lng, left(coalesce(CASE WHEN v_affiche IS NOT NULL THEN 'Affiche · ' END, '') || coalesce(p_appareil, ''), 200));
  END IF;
  v_apprenant := public.dossier_pointage_apprenant();
  IF v_apprenant IS NULL THEN
    RAISE EXCEPTION 'Votre compte n''est relié à aucun dossier : ni personnel, ni apprenant, ni pré-inscription. Faites votre pré-inscription ou demandez au secrétariat de valider votre compte.';
  END IF;
  RETURN public.enregistrer_pointage(auth.uid(), v_apprenant, 'qr', p_lat, p_lng, left(coalesce(CASE WHEN v_affiche IS NOT NULL THEN 'Affiche · ' END, '') || coalesce(p_appareil, ''), 200));
END $$;
GRANT EXECUTE ON FUNCTION public.pointer(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.pointer_differe(
  p_id UUID, p_jeton TEXT, p_moment TIMESTAMPTZ, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_appareil TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.pointage_reglages;
  v_role TEXT := public.mon_role();
  v_res JSONB;
  v_proprio UUID;
  v_aff TEXT;
  v_version INT;
  v_fenetre BIGINT;
  v_moment_fenetre BIGINT;
  v_apprenant UUID;
  v_personnel BOOLEAN;
  v_appareil TEXT := left('Hors ligne · ' || COALESCE(p_appareil, ''), 200);
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Votre compte doit être validé par la direction pour pointer.';
  END IF;
  -- Déjà reçu (renvoi après une coupure) : même réponse, pas de doublon
  SELECT profil_id, resultat INTO v_proprio, v_res FROM public.pointages_differes WHERE id = p_id;
  IF FOUND THEN
    IF v_proprio <> auth.uid() THEN RAISE EXCEPTION 'Identifiant de pointage déjà utilisé.'; END IF;
    RETURN v_res || jsonb_build_object('renvoi', TRUE);
  END IF;
  IF p_moment > now() + INTERVAL '10 minutes' THEN
    RAISE EXCEPTION 'La date ou l''heure du téléphone est en avance : corrigez-la dans les réglages du téléphone, puis pointez à nouveau.';
  END IF;
  IF p_moment < now() - INTERVAL '7 days' THEN
    RAISE EXCEPTION 'Pointage hors ligne de plus de 7 jours : présentez-vous à l''administration pour le faire enregistrer.';
  END IF;
  SELECT * INTO r FROM public.pointage_reglages WHERE id = 1;

  IF p_jeton LIKE 'AFF.%' THEN
    v_aff := split_part(p_jeton, '.', 2);
    BEGIN
      v_version := split_part(p_jeton, '.', 3)::INT;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'QR code non reconnu.';
    END;
    -- l'affiche en vigueur, ou la précédente si elle a été renouvelée entre-temps
    IF NOT r.affiches_actives OR v_aff NOT IN ('P', 'A') OR v_version NOT IN (r.version_affiche, r.version_affiche - 1)
       OR split_part(p_jeton, '.', 4) <> public.signature_pointage('affiche:' || v_aff || ':' || v_version) THEN
      RAISE EXCEPTION 'Cette affiche de pointage n''est pas (ou plus) valable.';
    END IF;
  ELSE
    BEGIN
      v_fenetre := split_part(p_jeton, '.', 1)::BIGINT;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'QR code non reconnu. Scannez l''affiche de pointage du centre.';
    END;
    v_moment_fenetre := floor(extract(epoch FROM p_moment) / r.rotation_s);
    IF v_fenetre NOT BETWEEN v_moment_fenetre - 4 AND v_moment_fenetre + 1
       OR split_part(p_jeton, '.', 2) <> public.signature_pointage('borne:' || v_fenetre) THEN
      RAISE EXCEPTION 'Le QR code de la borne ne correspond pas à l''heure du pointage.';
    END IF;
  END IF;

  IF r.geo_actif AND r.latitude IS NOT NULL AND r.longitude IS NOT NULL THEN
    IF p_lat IS NULL OR p_lng IS NULL THEN
      RAISE EXCEPTION 'Position GPS absente : le pointage hors ligne exige la localisation du téléphone.';
    END IF;
    IF public.distance_m(p_lat, p_lng, r.latitude, r.longitude) > r.rayon_m THEN
      RAISE EXCEPTION 'Au moment du scan, le téléphone était hors du centre (à % m).',
        round(public.distance_m(p_lat, p_lng, r.latitude, r.longitude));
    END IF;
  END IF;

  -- Toute affiche convient : la personne est reconnue par son compte (personnel, direction ou apprenant)
  v_personnel := public.est_personnel() OR v_role IN ('dg', 'fondateur', 'principal', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster');
  IF v_personnel THEN
    v_res := public.enregistrer_pointage_differe(auth.uid(), NULL, 'qr', p_moment, p_lat, p_lng, v_appareil);
  ELSE
    v_apprenant := public.dossier_pointage_apprenant();
    IF v_apprenant IS NULL THEN
      RAISE EXCEPTION 'Votre compte n''est relié à aucun dossier : ni personnel, ni apprenant, ni pré-inscription. Faites votre pré-inscription ou demandez au secrétariat de valider votre compte.';
    END IF;
    v_res := public.enregistrer_pointage_differe(auth.uid(), v_apprenant, 'qr', p_moment, p_lat, p_lng, v_appareil);
  END IF;
  INSERT INTO public.pointages_differes (id, profil_id, moment, resultat) VALUES (p_id, auth.uid(), p_moment, v_res);
  RETURN v_res;
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_differe(UUID, TEXT, TIMESTAMPTZ, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;
