-- =============================================================
-- CeFoPExD — Pointage par QR code (personnel et apprenants),
-- classe virtuelle / conférences (LiveKit), clés d'accès aux
-- formations en ligne, messagerie enrichie (groupes, pièces jointes,
-- réactions, appels audio et vidéo). Script idempotent.
-- =============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -------------------------------------------------------------
-- 1. RÔLE « FONDATEUR », SERVICES DU PERSONNEL, DÉPARTEMENTS
-- -------------------------------------------------------------
ALTER TABLE public.profils DROP CONSTRAINT IF EXISTS profils_role_check;
ALTER TABLE public.profils ADD CONSTRAINT profils_role_check
  CHECK (role IN ('visiteur', 'apprenant', 'parent', 'professeur', 'secretaire', 'pedagogique', 'admin', 'dg', 'fondateur'));

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_cible_role_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_cible_role_check
  CHECK (cible_role IN ('apprenant', 'parent', 'professeur', 'secretaire', 'pedagogique', 'admin', 'dg', 'fondateur', 'tous'));

-- Service (département) du membre du personnel, pour le pointage
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS service TEXT;

-- Département et horaires de chaque filière
ALTER TABLE public.filieres ADD COLUMN IF NOT EXISTS departement TEXT;
ALTER TABLE public.filieres ADD COLUMN IF NOT EXISTS heure_debut TIME;
ALTER TABLE public.filieres ADD COLUMN IF NOT EXISTS heure_fin TIME;
UPDATE public.filieres SET departement = CASE slug
    WHEN 'informatique' THEN 'Informatique & numérique'
    WHEN 'mecatronique' THEN 'Génie industriel'
    WHEN 'energie-renouvelable' THEN 'Génie industriel'
    WHEN 'agro-alimentaire' THEN 'Agro-alimentaire'
    WHEN 'langue-allemande' THEN 'Langues'
    WHEN 'formations-courtes' THEN 'Formation continue'
    ELSE 'Autres formations' END
  WHERE departement IS NULL;

CREATE OR REPLACE FUNCTION public.est_personnel() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur'])
$$;

-- Les demandes peuvent aussi être traitées par l'administration ; nouveaux types pour le personnel
ALTER TABLE public.demandes DROP CONSTRAINT IF EXISTS demandes_type_check;
ALTER TABLE public.demandes ADD CONSTRAINT demandes_type_check
  CHECK (type IN ('permission', 'absence', 'retard', 'conge', 'mission', 'autre'));
DROP POLICY IF EXISTS "Demandes : traitement" ON public.demandes;
CREATE POLICY "Demandes : traitement" ON public.demandes FOR UPDATE TO authenticated
  USING (public.a_role(ARRAY['dg', 'admin', 'secretaire'])) WITH CHECK (public.a_role(ARRAY['dg', 'admin', 'secretaire']));
DROP POLICY IF EXISTS "Demandes : lecture" ON public.demandes;
CREATE POLICY "Demandes : lecture" ON public.demandes FOR SELECT TO authenticated
  USING (demandeur_id = auth.uid() OR public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique', 'fondateur']));

-- Le pointage alimente la table des présences : pas de notification « appel enregistré » au DG à chaque scan
CREATE OR REPLACE FUNCTION public.notifier_appel() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(current_setting('cefopexd.pointage', TRUE), '') = 'on' THEN
    RETURN NULL;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.a_role(ARRAY['dg']) THEN
    PERFORM public.notifier_roles(ARRAY['dg'], 'Appel des présences enregistré',
      (SELECT trim(COALESCE(prenom, '') || ' ' || COALESCE(nom, '')) FROM public.profils WHERE id = auth.uid()), '/gestion/presences');
  END IF;
  RETURN NULL;
END $$;

-- -------------------------------------------------------------
-- 2. POINTAGE : réglages, secret, pointages
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pointage_reglages (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  heure_debut_personnel TIME NOT NULL DEFAULT '07:30',
  heure_fin_personnel TIME NOT NULL DEFAULT '17:30',
  heure_debut_apprenants TIME NOT NULL DEFAULT '08:00',
  heure_fin_apprenants TIME NOT NULL DEFAULT '17:00',
  tolerance_min INT NOT NULL DEFAULT 10 CHECK (tolerance_min BETWEEN 0 AND 120),
  jours INT[] NOT NULL DEFAULT ARRAY[1, 2, 3, 4, 5],     -- jours ouvrés (1 = lundi … 7 = dimanche)
  rotation_s INT NOT NULL DEFAULT 30 CHECK (rotation_s BETWEEN 10 AND 300),
  geo_actif BOOLEAN NOT NULL DEFAULT FALSE,             -- vérifier que la personne est bien au centre
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  rayon_m INT NOT NULL DEFAULT 300,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.pointage_reglages (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.pointage_reglages ENABLE ROW LEVEL SECURITY;

-- Secret de signature des QR codes : lisible par aucun utilisateur (fonctions internes uniquement)
CREATE TABLE IF NOT EXISTS public.pointage_secret (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  secret TEXT NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'hex')
);
INSERT INTO public.pointage_secret (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.pointage_secret ENABLE ROW LEVEL SECURITY;

-- Qui voit le pointage de tout le monde ? Qui le corrige ? Qui affiche la borne ?
CREATE OR REPLACE FUNCTION public.peut_voir_pointage() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique', 'fondateur'])
$$;
CREATE OR REPLACE FUNCTION public.peut_gerer_pointage() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin'])
$$;
CREATE OR REPLACE FUNCTION public.peut_afficher_borne() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'secretaire'])
$$;

DROP POLICY IF EXISTS "Réglages pointage : lecture" ON public.pointage_reglages;
CREATE POLICY "Réglages pointage : lecture" ON public.pointage_reglages FOR SELECT TO authenticated
  USING (public.mon_role() IS NOT NULL);
DROP POLICY IF EXISTS "Réglages pointage : gestion" ON public.pointage_reglages;
CREATE POLICY "Réglages pointage : gestion" ON public.pointage_reglages FOR UPDATE TO authenticated
  USING (public.peut_gerer_pointage()) WITH CHECK (public.peut_gerer_pointage());

CREATE TABLE IF NOT EXISTS public.pointages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  categorie TEXT NOT NULL CHECK (categorie IN ('personnel', 'apprenant')),
  profil_id UUID REFERENCES public.profils (id) ON DELETE CASCADE,
  apprenant_id UUID REFERENCES public.apprenants (id) ON DELETE CASCADE,
  personne_id UUID GENERATED ALWAYS AS (COALESCE(apprenant_id, profil_id)) STORED,
  jour DATE NOT NULL,
  arrivee TIMESTAMPTZ,
  depart TIMESTAMPTZ,
  heure_prevue TIME,
  retard_min INT NOT NULL DEFAULT 0,
  statut TEXT NOT NULL DEFAULT 'present' CHECK (statut IN ('present', 'retard', 'absent', 'permission')),
  depart_anticipe BOOLEAN NOT NULL DEFAULT FALSE,
  methode_arrivee TEXT CHECK (methode_arrivee IN ('qr', 'badge', 'manuel')),
  methode_depart TEXT CHECK (methode_depart IN ('qr', 'badge', 'manuel')),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  appareil TEXT,
  note TEXT,
  saisi_par UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (profil_id IS NOT NULL OR apprenant_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS pointages_personne_jour ON public.pointages (personne_id, jour);
CREATE INDEX IF NOT EXISTS pointages_jour_idx ON public.pointages (jour, categorie);
ALTER TABLE public.pointages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Pointages : lecture" ON public.pointages;
CREATE POLICY "Pointages : lecture" ON public.pointages FOR SELECT TO authenticated
  USING (public.peut_voir_pointage() OR profil_id = auth.uid()
         OR (apprenant_id IS NOT NULL AND public.est_parent_de(apprenant_id)));
DROP POLICY IF EXISTS "Pointages : saisie manuelle" ON public.pointages;
CREATE POLICY "Pointages : saisie manuelle" ON public.pointages FOR ALL TO authenticated
  USING (public.peut_gerer_pointage()) WITH CHECK (public.peut_gerer_pointage());

-- Le pointage d'un apprenant est reporté dans les présences (vues par les parents)
CREATE OR REPLACE FUNCTION public.pointage_vers_presence() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_statut TEXT;
BEGIN
  NEW.updated_at := now();
  IF NEW.apprenant_id IS NULL THEN RETURN NEW; END IF;
  v_statut := CASE
    WHEN NEW.statut = 'permission' THEN 'excuse'
    WHEN NEW.statut = 'absent' THEN 'absent'
    WHEN NEW.arrivee IS NOT NULL AND NEW.retard_min > 0 THEN 'retard'
    WHEN NEW.arrivee IS NOT NULL THEN 'present'
    ELSE NULL END;
  IF v_statut IS NOT NULL THEN
    PERFORM set_config('cefopexd.pointage', 'on', TRUE);
    INSERT INTO public.presences (apprenant_id, jour, statut, heure_arrivee, motif, saisi_par)
    VALUES (NEW.apprenant_id, NEW.jour, v_statut, (NEW.arrivee AT TIME ZONE 'Africa/Lome')::TIME,
            CASE WHEN NEW.methode_arrivee = 'manuel' THEN COALESCE(NEW.note, 'Saisie manuelle') ELSE 'Pointage QR' END,
            COALESCE(NEW.saisi_par, NEW.profil_id))
    ON CONFLICT (apprenant_id, jour) DO UPDATE
      SET statut = EXCLUDED.statut, heure_arrivee = EXCLUDED.heure_arrivee, motif = EXCLUDED.motif;
    PERFORM set_config('cefopexd.pointage', 'off', TRUE);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pointages_presence ON public.pointages;
CREATE TRIGGER pointages_presence BEFORE INSERT OR UPDATE ON public.pointages
  FOR EACH ROW EXECUTE FUNCTION public.pointage_vers_presence();

-- Jeton du QR code affiché sur la borne (change toutes les « rotation_s » secondes)
CREATE OR REPLACE FUNCTION public.signature_pointage(p_texte TEXT) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT left(encode(extensions.hmac(p_texte, (SELECT secret FROM public.pointage_secret WHERE id = 1), 'sha256'), 'hex'), 20)
$$;
REVOKE EXECUTE ON FUNCTION public.signature_pointage(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.jeton_pointage()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rot INT;
  v_fenetre BIGINT;
BEGIN
  IF NOT public.peut_afficher_borne() THEN
    RAISE EXCEPTION 'Accès refusé : seuls la direction, l''administration et le secrétariat affichent la borne.';
  END IF;
  SELECT rotation_s INTO v_rot FROM public.pointage_reglages WHERE id = 1;
  v_fenetre := floor(extract(epoch FROM now()) / v_rot);
  RETURN jsonb_build_object(
    'jeton', v_fenetre || '.' || public.signature_pointage('borne:' || v_fenetre),
    'expire_dans', v_rot - (floor(extract(epoch FROM now()))::BIGINT % v_rot),
    'rotation', v_rot);
END $$;
GRANT EXECUTE ON FUNCTION public.jeton_pointage() TO authenticated;

-- Badge personnel (QR à présenter à la borne quand on n'a pas de téléphone)
CREATE OR REPLACE FUNCTION public.code_badge(p_type TEXT, p_id UUID) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'CFX1.' || p_type || '.' || p_id || '.' || public.signature_pointage('badge:' || p_type || ':' || p_id)
$$;
REVOKE EXECUTE ON FUNCTION public.code_badge(TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mon_badge() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.code_badge('P', auth.uid()) WHERE public.mon_role() IS NOT NULL
$$;
GRANT EXECUTE ON FUNCTION public.mon_badge() TO authenticated;

-- Badges à imprimer (réservé aux gestionnaires du pointage)
CREATE OR REPLACE FUNCTION public.badges_pointage(p_categorie TEXT)
RETURNS TABLE (personne_id UUID, code TEXT, nom TEXT, prenom TEXT, detail TEXT, matricule TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, public.code_badge('P', p.id), p.nom, p.prenom, COALESCE(p.service, p.role), NULL::TEXT
  FROM public.profils p
  WHERE public.peut_afficher_borne() AND p_categorie = 'personnel' AND p.statut = 'valide'
    AND p.role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur')
  UNION ALL
  SELECT a.id, public.code_badge('A', a.id), a.nom, a.prenom, f.nom, a.matricule
  FROM public.apprenants a LEFT JOIN public.filieres f ON f.id = a.filiere_id
  WHERE public.peut_afficher_borne() AND p_categorie = 'apprenant' AND a.statut = 'actif'
  ORDER BY 3, 4
$$;
GRANT EXECUTE ON FUNCTION public.badges_pointage(TEXT) TO authenticated;

-- Distance en mètres entre deux points GPS
CREATE OR REPLACE FUNCTION public.distance_m(lat1 DOUBLE PRECISION, lng1 DOUBLE PRECISION, lat2 DOUBLE PRECISION, lng2 DOUBLE PRECISION)
RETURNS DOUBLE PRECISION LANGUAGE sql IMMUTABLE AS $$
  SELECT 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- Enregistre une arrivée ou un départ (fonction interne)
CREATE OR REPLACE FUNCTION public.enregistrer_pointage(
  p_profil UUID, p_apprenant UUID, p_methode TEXT, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_appareil TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.pointage_reglages;
  p public.pointages;
  v_local TIMESTAMP := now() AT TIME ZONE 'Africa/Lome';
  v_jour DATE := (now() AT TIME ZONE 'Africa/Lome')::DATE;
  v_heure TIME := (now() AT TIME ZONE 'Africa/Lome')::TIME;
  v_debut TIME;
  v_fin TIME;
  v_retard INT;
  v_nom TEXT;
  v_cat TEXT := CASE WHEN p_apprenant IS NULL THEN 'personnel' ELSE 'apprenant' END;
  v_ouvre BOOLEAN;
BEGIN
  SELECT * INTO r FROM public.pointage_reglages WHERE id = 1;
  v_ouvre := extract(isodow FROM v_local)::INT = ANY (r.jours);

  IF p_apprenant IS NOT NULL THEN
    SELECT COALESCE(f.heure_debut, r.heure_debut_apprenants), COALESCE(f.heure_fin, r.heure_fin_apprenants),
           trim(a.prenom || ' ' || a.nom)
      INTO v_debut, v_fin, v_nom
      FROM public.apprenants a LEFT JOIN public.filieres f ON f.id = a.filiere_id WHERE a.id = p_apprenant;
  ELSE
    SELECT r.heure_debut_personnel, r.heure_fin_personnel, trim(COALESCE(pr.prenom, '') || ' ' || COALESCE(pr.nom, ''))
      INTO v_debut, v_fin, v_nom FROM public.profils pr WHERE pr.id = p_profil;
  END IF;

  SELECT * INTO p FROM public.pointages WHERE personne_id = COALESCE(p_apprenant, p_profil) AND jour = v_jour FOR UPDATE;

  -- ARRIVÉE
  IF p.id IS NULL OR p.arrivee IS NULL THEN
    v_retard := GREATEST(0, floor(extract(epoch FROM (v_heure - v_debut)) / 60))::INT;
    IF NOT v_ouvre OR v_retard <= r.tolerance_min THEN v_retard := 0; END IF;
    INSERT INTO public.pointages (categorie, profil_id, apprenant_id, jour, arrivee, heure_prevue, retard_min, statut,
                                  methode_arrivee, latitude, longitude, appareil, saisi_par)
    VALUES (v_cat, p_profil, p_apprenant, v_jour, now(), v_debut, v_retard,
            CASE WHEN v_retard > 0 THEN 'retard' ELSE 'present' END,
            p_methode, p_lat, p_lng, left(p_appareil, 200), auth.uid())
    ON CONFLICT (personne_id, jour) DO UPDATE SET
      arrivee = EXCLUDED.arrivee, heure_prevue = EXCLUDED.heure_prevue, retard_min = EXCLUDED.retard_min,
      statut = EXCLUDED.statut, methode_arrivee = EXCLUDED.methode_arrivee, latitude = EXCLUDED.latitude,
      longitude = EXCLUDED.longitude, appareil = EXCLUDED.appareil, saisi_par = EXCLUDED.saisi_par;
    RETURN jsonb_build_object('action', 'arrivee', 'nom', v_nom, 'heure', to_char(v_heure, 'HH24:MI'),
      'retard_min', v_retard, 'heure_prevue', to_char(v_debut, 'HH24:MI'), 'categorie', v_cat);
  END IF;

  -- Double scan rapproché : rien à faire
  IF now() - COALESCE(p.depart, p.arrivee) < INTERVAL '3 minutes' THEN
    RETURN jsonb_build_object('action', 'deja', 'nom', v_nom,
      'heure', to_char(COALESCE(p.depart, p.arrivee) AT TIME ZONE 'Africa/Lome', 'HH24:MI'),
      'retard_min', p.retard_min, 'categorie', v_cat, 'type', CASE WHEN p.depart IS NULL THEN 'arrivee' ELSE 'depart' END);
  END IF;

  -- DÉPART (un nouveau scan plus tard remplace l'heure de départ)
  UPDATE public.pointages SET depart = now(), methode_depart = p_methode,
    depart_anticipe = v_ouvre AND v_heure < v_fin
  WHERE id = p.id;
  RETURN jsonb_build_object('action', 'depart', 'nom', v_nom, 'heure', to_char(v_heure, 'HH24:MI'),
    'arrivee', to_char(p.arrivee AT TIME ZONE 'Africa/Lome', 'HH24:MI'),
    'anticipe', v_ouvre AND v_heure < v_fin, 'heure_fin', to_char(v_fin, 'HH24:MI'), 'categorie', v_cat,
    'duree_min', floor(extract(epoch FROM (now() - p.arrivee)) / 60)::INT);
END $$;
REVOKE EXECUTE ON FUNCTION public.enregistrer_pointage(UUID, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC, anon, authenticated;

-- Pointage par la personne elle-même : elle a scanné le QR de la borne avec son téléphone
CREATE OR REPLACE FUNCTION public.pointer(p_jeton TEXT, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_appareil TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.pointage_reglages;
  v_fenetre BIGINT;
  v_actuelle BIGINT;
  v_apprenant UUID;
  v_role TEXT := public.mon_role();
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'Votre compte doit être validé par la direction pour pointer.';
  END IF;
  SELECT * INTO r FROM public.pointage_reglages WHERE id = 1;

  -- QR code valable pendant sa fenêtre et la précédente (marge de scan)
  BEGIN
    v_fenetre := split_part(p_jeton, '.', 1)::BIGINT;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'QR code non reconnu. Scannez le QR code affiché sur la borne du centre.';
  END;
  v_actuelle := floor(extract(epoch FROM now()) / r.rotation_s);
  IF v_fenetre NOT IN (v_actuelle, v_actuelle - 1, v_actuelle - 2)
     OR split_part(p_jeton, '.', 2) <> public.signature_pointage('borne:' || v_fenetre) THEN
    RAISE EXCEPTION 'QR code expiré. Scannez à nouveau le QR code affiché sur la borne (il change toutes les % secondes).', r.rotation_s;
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

  IF public.est_personnel() THEN
    RETURN public.enregistrer_pointage(auth.uid(), NULL, 'qr', p_lat, p_lng, p_appareil);
  END IF;
  SELECT id INTO v_apprenant FROM public.apprenants WHERE profil_id = auth.uid() AND statut = 'actif' LIMIT 1;
  IF v_apprenant IS NULL THEN
    RAISE EXCEPTION 'Votre compte n''est rattaché ni au personnel ni à un dossier apprenant actif. Adressez-vous au secrétariat.';
  END IF;
  RETURN public.enregistrer_pointage(auth.uid(), v_apprenant, 'qr', p_lat, p_lng, p_appareil);
END $$;
GRANT EXECUTE ON FUNCTION public.pointer(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;

-- Pointage à la borne en scannant le badge de la personne
CREATE OR REPLACE FUNCTION public.pointer_badge(p_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_type TEXT := split_part(p_code, '.', 2);
  v_id UUID;
  v_profil UUID;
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
    SELECT profil_id INTO v_profil FROM public.apprenants WHERE id = v_id AND statut = 'actif';
    IF NOT FOUND THEN RAISE EXCEPTION 'Apprenant introuvable ou inactif.'; END IF;
    RETURN public.enregistrer_pointage(v_profil, v_id, 'badge', NULL, NULL, 'Borne');
  END IF;
  IF EXISTS (SELECT 1 FROM public.profils WHERE id = v_id AND statut = 'valide'
             AND role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur')) THEN
    RETURN public.enregistrer_pointage(v_id, NULL, 'badge', NULL, NULL, 'Borne');
  END IF;
  SELECT id INTO v_profil FROM public.apprenants WHERE profil_id = v_id AND statut = 'actif' LIMIT 1;
  IF v_profil IS NULL THEN RAISE EXCEPTION 'Ce badge ne correspond à aucun membre actif.'; END IF;
  RETURN public.enregistrer_pointage(v_id, v_profil, 'badge', NULL, NULL, 'Borne');
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_badge(TEXT) TO authenticated;

-- Situation de chaque personne, jour par jour (présent, retard, absent, permission, repos…)
CREATE OR REPLACE FUNCTION public.statuts_pointage(p_debut DATE, p_fin DATE, p_categorie TEXT, p_personne UUID DEFAULT NULL)
RETURNS TABLE (
  personne_id UUID, categorie TEXT, profil_id UUID, apprenant_id UUID, nom TEXT, prenom TEXT, matricule TEXT,
  role TEXT, service TEXT, filiere_id UUID, filiere TEXT, departement TEXT, jour DATE,
  arrivee TIMESTAMPTZ, depart TIMESTAMPTZ, heure_prevue TIME, retard_min INT, depart_anticipe BOOLEAN,
  methode TEXT, statut TEXT, motif TEXT, pointage_id UUID
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (SELECT * FROM public.pointage_reglages WHERE id = 1),
  autorise AS (
    SELECT public.peut_voir_pointage() AS tout
  ),
  personnes AS (
    SELECT p.id AS personne_id, 'personnel'::TEXT AS categorie, p.id AS profil_id, NULL::UUID AS apprenant_id,
           p.nom, p.prenom, NULL::TEXT AS matricule, p.role, p.service, NULL::UUID AS filiere_id,
           NULL::TEXT AS filiere, NULL::TEXT AS departement,
           (SELECT heure_debut_personnel FROM r) AS debut
    FROM public.profils p
    WHERE p_categorie IN ('personnel', 'tous') AND p.statut = 'valide'
      AND p.role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur')
    UNION ALL
    SELECT a.id, 'apprenant', a.profil_id, a.id, a.nom, a.prenom, a.matricule, 'apprenant', NULL,
           a.filiere_id, f.nom, f.departement, COALESCE(f.heure_debut, (SELECT heure_debut_apprenants FROM r))
    FROM public.apprenants a LEFT JOIN public.filieres f ON f.id = a.filiere_id
    WHERE p_categorie IN ('apprenant', 'tous') AND a.statut = 'actif'
  ),
  visibles AS (
    SELECT pe.* FROM personnes pe, autorise
    WHERE (p_personne IS NULL OR pe.personne_id = p_personne)
      AND (autorise.tout OR pe.profil_id = auth.uid()
           OR (pe.apprenant_id IS NOT NULL AND public.est_parent_de(pe.apprenant_id)))
  ),
  jours AS (SELECT d::DATE AS jour FROM generate_series(p_debut, LEAST(p_fin, p_debut + 92), INTERVAL '1 day') d)
  SELECT v.personne_id, v.categorie, v.profil_id, v.apprenant_id, v.nom, v.prenom, v.matricule, v.role, v.service,
         v.filiere_id, v.filiere, v.departement, j.jour,
         pt.arrivee, pt.depart, COALESCE(pt.heure_prevue, v.debut), COALESCE(pt.retard_min, 0),
         COALESCE(pt.depart_anticipe, FALSE), pt.methode_arrivee,
         CASE
           WHEN pt.arrivee IS NOT NULL AND pt.retard_min > 0 THEN 'retard'
           WHEN pt.arrivee IS NOT NULL THEN 'present'
           WHEN pt.statut = 'permission' OR dm.id IS NOT NULL THEN 'permission'
           WHEN pt.statut = 'absent' THEN 'absent'
           WHEN NOT (extract(isodow FROM j.jour)::INT = ANY ((SELECT jours FROM r)::INT[])) THEN 'repos'
           WHEN j.jour > (now() AT TIME ZONE 'Africa/Lome')::DATE THEN 'attendu'
           WHEN j.jour = (now() AT TIME ZONE 'Africa/Lome')::DATE
                AND (now() AT TIME ZONE 'Africa/Lome')::TIME < v.debut + make_interval(mins => (SELECT tolerance_min FROM r)) THEN 'attendu'
           ELSE 'absent'
         END,
         COALESCE(pt.note, dm.type || ' : ' || dm.motif),
         pt.id
  FROM visibles v
  CROSS JOIN jours j
  LEFT JOIN public.pointages pt ON pt.personne_id = v.personne_id AND pt.jour = j.jour
  LEFT JOIN LATERAL (
    SELECT d.id, d.type, d.motif FROM public.demandes d
    WHERE d.statut = 'approuvee' AND d.type IN ('permission', 'absence', 'conge', 'mission')
      AND j.jour BETWEEN d.date_debut AND COALESCE(d.date_fin, d.date_debut)
      AND ((v.apprenant_id IS NOT NULL AND d.apprenant_id = v.apprenant_id)
           OR (v.apprenant_id IS NULL AND d.demandeur_id = v.profil_id AND d.apprenant_id IS NULL))
    LIMIT 1
  ) dm ON TRUE
  ORDER BY j.jour DESC, v.nom, v.prenom
$$;
GRANT EXECUTE ON FUNCTION public.statuts_pointage(DATE, DATE, TEXT, UUID) TO authenticated;

-- Bilan par personne sur une période
CREATE OR REPLACE FUNCTION public.bilan_pointage(p_debut DATE, p_fin DATE, p_categorie TEXT)
RETURNS TABLE (
  personne_id UUID, categorie TEXT, nom TEXT, prenom TEXT, matricule TEXT, role TEXT, service TEXT,
  filiere TEXT, departement TEXT, jours_ouvres INT, presents INT, retards INT, minutes_retard INT,
  absences INT, permissions INT, departs_anticipes INT, minutes_travail INT
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.personne_id, s.categorie, s.nom, s.prenom, s.matricule, s.role, s.service, s.filiere, s.departement,
    count(*) FILTER (WHERE s.statut <> 'repos' AND s.jour <= (now() AT TIME ZONE 'Africa/Lome')::DATE)::INT,
    count(*) FILTER (WHERE s.statut IN ('present', 'retard'))::INT,
    count(*) FILTER (WHERE s.statut = 'retard')::INT,
    COALESCE(sum(s.retard_min) FILTER (WHERE s.statut = 'retard'), 0)::INT,
    count(*) FILTER (WHERE s.statut = 'absent')::INT,
    count(*) FILTER (WHERE s.statut = 'permission')::INT,
    count(*) FILTER (WHERE s.depart_anticipe)::INT,
    COALESCE(sum(extract(epoch FROM (s.depart - s.arrivee)) / 60) FILTER (WHERE s.depart IS NOT NULL), 0)::INT
  FROM public.statuts_pointage(p_debut, p_fin, p_categorie) s
  WHERE public.peut_voir_pointage()
  GROUP BY s.personne_id, s.categorie, s.nom, s.prenom, s.matricule, s.role, s.service, s.filiere, s.departement
  ORDER BY s.nom, s.prenom
$$;
GRANT EXECUTE ON FUNCTION public.bilan_pointage(DATE, DATE, TEXT) TO authenticated;

-- Nouveau secret : tous les badges imprimés deviennent invalides
CREATE OR REPLACE FUNCTION public.renouveler_secret_pointage() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.a_role(ARRAY['dg']) THEN RAISE EXCEPTION 'Action réservée au Directeur Général.'; END IF;
  UPDATE public.pointage_secret SET secret = encode(extensions.gen_random_bytes(32), 'hex') WHERE id = 1;
END $$;
GRANT EXECUTE ON FUNCTION public.renouveler_secret_pointage() TO authenticated;

-- -------------------------------------------------------------
-- 3. CLASSE VIRTUELLE : cours en ligne, réunions, événements, directs
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sessions_live (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titre TEXT NOT NULL CHECK (length(titre) BETWEEN 2 AND 160),
  description TEXT,
  type TEXT NOT NULL DEFAULT 'cours' CHECK (type IN ('cours', 'reunion', 'evenement', 'direct')),
  filiere_id UUID REFERENCES public.filieres (id) ON DELETE SET NULL,
  matiere_id UUID REFERENCES public.matieres (id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES public.conversations (id) ON DELETE CASCADE,
  animateur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  debut TIMESTAMPTZ NOT NULL,
  duree_min INT NOT NULL DEFAULT 60 CHECK (duree_min BETWEEN 5 AND 720),
  fuseau TEXT,
  statut TEXT NOT NULL DEFAULT 'programmee' CHECK (statut IN ('programmee', 'en_direct', 'terminee', 'annulee')),
  -- filiere : apprenants de la filière (+ clés) · personnel · membres : tous les inscrits validés
  -- groupe : membres d'une discussion · public : toute personne qui a le lien · invites : liste fermée
  acces TEXT NOT NULL DEFAULT 'filiere' CHECK (acces IN ('filiere', 'personnel', 'membres', 'groupe', 'public', 'invites')),
  cle_requise BOOLEAN NOT NULL DEFAULT FALSE,
  salle TEXT NOT NULL UNIQUE DEFAULT ('cours-' || replace(gen_random_uuid()::TEXT, '-', '')),
  salle_attente BOOLEAN NOT NULL DEFAULT FALSE,
  micro_coupe_entree BOOLEAN NOT NULL DEFAULT TRUE,
  camera_coupee_entree BOOLEAN NOT NULL DEFAULT FALSE,
  participants_parlent BOOLEAN NOT NULL DEFAULT TRUE,   -- FALSE = mode conférence : la parole est donnée par l'animateur
  chat_actif BOOLEAN NOT NULL DEFAULT TRUE,
  partage_ecran TEXT NOT NULL DEFAULT 'animateurs' CHECK (partage_ecran IN ('animateurs', 'tous')),
  enregistrement_auto BOOLEAN NOT NULL DEFAULT FALSE,
  exclus TEXT[] NOT NULL DEFAULT '{}',
  debut_reel TIMESTAMPTZ,
  fin_reel TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (acces <> 'filiere' OR filiere_id IS NOT NULL),
  CHECK (acces <> 'groupe' OR conversation_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS sessions_live_debut_idx ON public.sessions_live (debut);
CREATE INDEX IF NOT EXISTS sessions_live_filiere_idx ON public.sessions_live (filiere_id);
ALTER TABLE public.sessions_live ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.session_participants (
  session_id UUID NOT NULL REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  profil_id UUID NOT NULL REFERENCES public.profils (id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'invite' CHECK (role IN ('coanimateur', 'invite')),
  ajoute_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, profil_id)
);
ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;

-- Clés d'accès aux formations en ligne (vendues ou remises aux apprenants)
CREATE TABLE IF NOT EXISTS public.cles_acces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  libelle TEXT,
  portee TEXT NOT NULL DEFAULT 'filiere' CHECK (portee IN ('filiere', 'session', 'toutes')),
  filiere_id UUID REFERENCES public.filieres (id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  max_utilisations INT CHECK (max_utilisations IS NULL OR max_utilisations > 0),
  utilisations INT NOT NULL DEFAULT 0,
  expire_le TIMESTAMPTZ,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  cree_par UUID DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (portee <> 'filiere' OR filiere_id IS NOT NULL),
  CHECK (portee <> 'session' OR session_id IS NOT NULL)
);
ALTER TABLE public.cles_acces ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.cles_utilisations (
  cle_id UUID NOT NULL REFERENCES public.cles_acces (id) ON DELETE CASCADE,
  profil_id UUID NOT NULL REFERENCES public.profils (id) ON DELETE CASCADE,
  utilise_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cle_id, profil_id)
);
ALTER TABLE public.cles_utilisations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.peut_gerer_classes() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'pedagogique'])
$$;

-- La personne connectée a-t-elle une clé valable pour cette session ?
CREATE OR REPLACE FUNCTION public.a_cle_pour(p_session UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.cles_utilisations u
    JOIN public.cles_acces c ON c.id = u.cle_id
    JOIN public.sessions_live s ON s.id = p_session
    WHERE u.profil_id = auth.uid() AND c.actif AND (c.expire_le IS NULL OR c.expire_le > now())
      AND (c.portee = 'toutes' OR (c.portee = 'session' AND c.session_id = s.id)
           OR (c.portee = 'filiere' AND c.filiere_id = s.filiere_id))
  )
$$;

-- Droit de la personne connectée sur une session : 'animateur', 'participant' ou NULL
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
  ELSIF s.acces = 'groupe' THEN
    v_ok := public.est_membre(s.conversation_id);
  ELSIF s.acces = 'filiere' THEN
    v_ok := public.a_role(ARRAY['fondateur', 'pedagogique', 'secretaire'])
      OR EXISTS (SELECT 1 FROM public.professeurs pr JOIN public.professeur_matieres pm ON pm.professeur_id = pr.id
                 JOIN public.matieres m ON m.id = pm.matiere_id WHERE pr.profil_id = auth.uid() AND m.filiere_id = s.filiere_id)
      OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = auth.uid() AND a.filiere_id = s.filiere_id AND a.statut = 'actif')
      OR public.a_cle_pour(s.id);
  END IF;
  -- Formation en ligne payante : une clé est exigée des apprenants
  IF v_ok AND s.cle_requise AND NOT public.est_personnel() AND NOT public.a_cle_pour(s.id)
     AND NOT EXISTS (SELECT 1 FROM public.session_participants sp WHERE sp.session_id = s.id AND sp.profil_id = auth.uid()) THEN
    RETURN 'cle';
  END IF;
  RETURN CASE WHEN v_ok THEN 'participant' ELSE NULL END;
END $$;
GRANT EXECUTE ON FUNCTION public.acces_session(UUID) TO authenticated, anon;

DROP POLICY IF EXISTS "Sessions : lecture" ON public.sessions_live;
CREATE POLICY "Sessions : lecture" ON public.sessions_live FOR SELECT TO authenticated
  USING (public.acces_session(id) IS NOT NULL OR public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'fondateur']));
DROP POLICY IF EXISTS "Sessions : lecture publique" ON public.sessions_live;
CREATE POLICY "Sessions : lecture publique" ON public.sessions_live FOR SELECT TO anon
  USING (acces = 'public' AND statut <> 'annulee');
DROP POLICY IF EXISTS "Sessions : programmation" ON public.sessions_live;
CREATE POLICY "Sessions : programmation" ON public.sessions_live FOR INSERT TO authenticated
  WITH CHECK (
    (animateur_id = auth.uid() OR public.peut_gerer_classes())
    AND (public.est_personnel() OR (acces = 'groupe' AND public.est_membre(conversation_id)))
  );
DROP POLICY IF EXISTS "Sessions : modification" ON public.sessions_live;
CREATE POLICY "Sessions : modification" ON public.sessions_live FOR UPDATE TO authenticated
  USING (public.acces_session(id) = 'animateur' OR public.peut_gerer_classes())
  WITH CHECK (public.acces_session(id) = 'animateur' OR public.peut_gerer_classes());
DROP POLICY IF EXISTS "Sessions : suppression" ON public.sessions_live;
CREATE POLICY "Sessions : suppression" ON public.sessions_live FOR DELETE TO authenticated
  USING (animateur_id = auth.uid() OR public.peut_gerer_classes());

DROP POLICY IF EXISTS "Participants session : lecture" ON public.session_participants;
CREATE POLICY "Participants session : lecture" ON public.session_participants FOR SELECT TO authenticated
  USING (profil_id = auth.uid() OR public.acces_session(session_id) = 'animateur' OR public.peut_gerer_classes());
DROP POLICY IF EXISTS "Participants session : gestion" ON public.session_participants;
CREATE POLICY "Participants session : gestion" ON public.session_participants FOR ALL TO authenticated
  USING (public.acces_session(session_id) = 'animateur' OR public.peut_gerer_classes())
  WITH CHECK (public.acces_session(session_id) = 'animateur' OR public.peut_gerer_classes());

CREATE OR REPLACE FUNCTION public.horodater_session() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sessions_live_horodater ON public.sessions_live;
CREATE TRIGGER sessions_live_horodater BEFORE UPDATE ON public.sessions_live
  FOR EACH ROW EXECUTE FUNCTION public.horodater_session();

-- Les personnes concernées sont prévenues dès qu'un cours est programmé
CREATE OR REPLACE FUNCTION public.notifier_session() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_titre TEXT := CASE NEW.type WHEN 'cours' THEN 'Cours en ligne programmé : ' WHEN 'reunion' THEN 'Réunion en ligne : '
                  WHEN 'evenement' THEN 'Événement en direct : ' ELSE 'Direct : ' END || NEW.titre;
  v_msg TEXT := 'Le ' || to_char(NEW.debut AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY à HH24:MI') || ' (heure de Lomé)';
  v_lien TEXT := '/classe/' || NEW.id;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (NEW.debut IS DISTINCT FROM OLD.debut OR (NEW.statut = 'annulee' AND OLD.statut <> 'annulee')) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_titre := CASE WHEN NEW.statut = 'annulee' THEN 'Annulé : ' ELSE 'Horaire modifié : ' END || NEW.titre;
  END IF;
  IF NEW.type = 'direct' THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (destinataire_id, titre, message, lien)
  SELECT DISTINCT x.id, v_titre, v_msg, v_lien FROM (
    SELECT a.profil_id AS id FROM public.apprenants a
      WHERE NEW.acces = 'filiere' AND a.filiere_id = NEW.filiere_id AND a.statut = 'actif' AND a.profil_id IS NOT NULL
    UNION SELECT u.profil_id FROM public.cles_utilisations u JOIN public.cles_acces c ON c.id = u.cle_id
      WHERE NEW.acces = 'filiere' AND c.actif AND (c.portee = 'toutes' OR c.filiere_id = NEW.filiere_id)
    UNION SELECT p.id FROM public.profils p
      WHERE p.statut = 'valide' AND ((NEW.acces = 'personnel' AND p.role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur'))
                                     OR NEW.acces IN ('membres', 'public'))
    UNION SELECT m.profil_id FROM public.conversation_membres m WHERE NEW.acces = 'groupe' AND m.conversation_id = NEW.conversation_id
    UNION SELECT sp.profil_id FROM public.session_participants sp WHERE sp.session_id = NEW.id
  ) x WHERE x.id IS NOT NULL AND x.id <> NEW.animateur_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sessions_live_notifier ON public.sessions_live;
CREATE TRIGGER sessions_live_notifier AFTER INSERT OR UPDATE ON public.sessions_live
  FOR EACH ROW EXECUTE FUNCTION public.notifier_session();

CREATE OR REPLACE FUNCTION public.notifier_invite() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notifier_profil(NEW.profil_id,
    CASE WHEN NEW.role = 'coanimateur' THEN 'Vous co-animez : ' ELSE 'Vous êtes invité(e) : ' END || s.titre,
    'Le ' || to_char(s.debut AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY à HH24:MI') || ' (heure de Lomé)', '/classe/' || s.id)
  FROM public.sessions_live s WHERE s.id = NEW.session_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS session_participants_notifier ON public.session_participants;
CREATE TRIGGER session_participants_notifier AFTER INSERT ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.notifier_invite();

-- Présence dans les salles (remplie par le serveur à partir des événements LiveKit)
CREATE TABLE IF NOT EXISTS public.session_presences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  identite TEXT NOT NULL,
  profil_id UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  nom TEXT,
  entree TIMESTAMPTZ NOT NULL DEFAULT now(),
  sortie TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS session_presences_idx ON public.session_presences (session_id, identite);
ALTER TABLE public.session_presences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Présences session : lecture" ON public.session_presences;
CREATE POLICY "Présences session : lecture" ON public.session_presences FOR SELECT TO authenticated
  USING (profil_id = auth.uid() OR public.acces_session(session_id) = 'animateur'
         OR public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'fondateur']));

-- Enregistrements des cours (fichiers vidéo déposés dans Cloudflare R2 par LiveKit)
CREATE TABLE IF NOT EXISTS public.session_enregistrements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  egress_id TEXT UNIQUE,
  statut TEXT NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'termine', 'echec')),
  cle_fichier TEXT,
  taille BIGINT,
  duree_s INT,
  lance_par UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  debut TIMESTAMPTZ NOT NULL DEFAULT now(),
  fin TIMESTAMPTZ
);
ALTER TABLE public.session_enregistrements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enregistrements : lecture" ON public.session_enregistrements;
CREATE POLICY "Enregistrements : lecture" ON public.session_enregistrements FOR SELECT TO authenticated
  USING (public.acces_session(session_id) IN ('animateur', 'participant')
         OR public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'fondateur']));

-- Supports de cours (documents partagés avec la classe)
CREATE TABLE IF NOT EXISTS public.session_supports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions_live (id) ON DELETE CASCADE,
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  nom TEXT NOT NULL,
  cle TEXT NOT NULL,
  stockage TEXT NOT NULL DEFAULT 'r2' CHECK (stockage IN ('r2', 'supabase')),
  taille BIGINT,
  type_mime TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.session_supports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Supports : lecture" ON public.session_supports;
CREATE POLICY "Supports : lecture" ON public.session_supports FOR SELECT TO authenticated
  USING (public.acces_session(session_id) IN ('animateur', 'participant')
         OR public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'fondateur']));
DROP POLICY IF EXISTS "Supports : dépôt" ON public.session_supports;
CREATE POLICY "Supports : dépôt" ON public.session_supports FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND public.acces_session(session_id) = 'animateur');
DROP POLICY IF EXISTS "Supports : suppression" ON public.session_supports;
CREATE POLICY "Supports : suppression" ON public.session_supports FOR DELETE TO authenticated
  USING (auteur_id = auth.uid() OR public.acces_session(session_id) = 'animateur');

-- Clés d'accès
DROP POLICY IF EXISTS "Clés : gestion" ON public.cles_acces;
CREATE POLICY "Clés : gestion" ON public.cles_acces FOR ALL TO authenticated
  USING (public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'secretaire']))
  WITH CHECK (public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'secretaire']));
DROP POLICY IF EXISTS "Clés : les miennes" ON public.cles_acces;
CREATE POLICY "Clés : les miennes" ON public.cles_acces FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.cles_utilisations u WHERE u.cle_id = id AND u.profil_id = auth.uid()));
DROP POLICY IF EXISTS "Utilisations : lecture" ON public.cles_utilisations;
CREATE POLICY "Utilisations : lecture" ON public.cles_utilisations FOR SELECT TO authenticated
  USING (profil_id = auth.uid() OR public.a_role(ARRAY['dg', 'admin', 'pedagogique', 'secretaire']));

CREATE OR REPLACE FUNCTION public.utiliser_cle(p_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.cles_acces;
  v_portee TEXT;
BEGIN
  IF auth.uid() IS NULL OR public.mon_role() IS NULL THEN
    RAISE EXCEPTION 'Votre compte doit être validé pour utiliser une clé d''accès.';
  END IF;
  SELECT * INTO c FROM public.cles_acces WHERE upper(code) = upper(trim(p_code)) FOR UPDATE;
  IF NOT FOUND OR NOT c.actif THEN RAISE EXCEPTION 'Clé d''accès inconnue ou désactivée.'; END IF;
  IF c.expire_le IS NOT NULL AND c.expire_le < now() THEN RAISE EXCEPTION 'Cette clé d''accès a expiré.'; END IF;
  IF EXISTS (SELECT 1 FROM public.cles_utilisations WHERE cle_id = c.id AND profil_id = auth.uid()) THEN
    RAISE EXCEPTION 'Vous avez déjà activé cette clé.';
  END IF;
  IF c.max_utilisations IS NOT NULL AND c.utilisations >= c.max_utilisations THEN
    RAISE EXCEPTION 'Cette clé a atteint son nombre maximal d''utilisations.';
  END IF;
  INSERT INTO public.cles_utilisations (cle_id, profil_id) VALUES (c.id, auth.uid());
  UPDATE public.cles_acces SET utilisations = utilisations + 1 WHERE id = c.id;
  SELECT CASE c.portee
    WHEN 'toutes' THEN 'toutes les formations en ligne'
    WHEN 'filiere' THEN 'les cours en ligne de la filière ' || (SELECT nom FROM public.filieres WHERE id = c.filiere_id)
    ELSE 'la session « ' || (SELECT titre FROM public.sessions_live WHERE id = c.session_id) || ' »' END
  INTO v_portee;
  RETURN jsonb_build_object('portee', v_portee, 'session_id', c.session_id);
END $$;
GRANT EXECUTE ON FUNCTION public.utiliser_cle(TEXT) TO authenticated;

-- -------------------------------------------------------------
-- 4. MESSAGERIE : groupes avec administrateurs, pièces jointes,
--    réponses, réactions, suppression, appels audio et vidéo
-- -------------------------------------------------------------
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS annonce BOOLEAN NOT NULL DEFAULT FALSE;   -- seuls les admins écrivent
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS categorie TEXT NOT NULL DEFAULT 'libre';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS filiere_id UUID REFERENCES public.filieres (id) ON DELETE SET NULL;
ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_categorie_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_categorie_check
  CHECK (categorie IN ('libre', 'filiere', 'personnel', 'administration', 'fondateurs', 'professeurs', 'apprenants', 'tous'));
CREATE UNIQUE INDEX IF NOT EXISTS conversations_officielles ON public.conversations (categorie, COALESCE(filiere_id, '00000000-0000-0000-0000-000000000000'::UUID))
  WHERE categorie <> 'libre';

ALTER TABLE public.conversation_membres ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'membre';
ALTER TABLE public.conversation_membres DROP CONSTRAINT IF EXISTS conversation_membres_role_check;
ALTER TABLE public.conversation_membres ADD CONSTRAINT conversation_membres_role_check CHECK (role IN ('admin', 'membre'));
ALTER TABLE public.conversation_membres ADD COLUMN IF NOT EXISTS sourdine BOOLEAN NOT NULL DEFAULT FALSE;
-- Le créateur d'un groupe en est administrateur
UPDATE public.conversation_membres m SET role = 'admin'
  FROM public.conversations c WHERE c.id = m.conversation_id AND c.cree_par = m.profil_id AND m.role <> 'admin';

ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_contenu_check;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_contenu_check CHECK (length(contenu) <= 4000);
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'texte';
ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_type_check;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_type_check
  CHECK (type IN ('texte', 'image', 'video', 'audio', 'fichier', 'appel', 'direct', 'systeme'));
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS fichier JSONB;        -- { cle, stockage, nom, taille, mime, duree }
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS reponse_a UUID REFERENCES public.chat_messages (id) ON DELETE SET NULL;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS modifie_le TIMESTAMPTZ;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS supprime BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::JSONB;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS lien TEXT;

CREATE OR REPLACE FUNCTION public.est_admin_conv(p_conv UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_membres WHERE conversation_id = p_conv AND profil_id = auth.uid() AND role = 'admin')
      OR EXISTS (SELECT 1 FROM public.conversations WHERE id = p_conv AND cree_par = auth.uid())
      OR public.a_role(ARRAY['dg'])
$$;

-- Tout membre validé peut créer une discussion ou un groupe
DROP POLICY IF EXISTS "Conversations : création" ON public.conversations;
CREATE POLICY "Conversations : création" ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (cree_par = auth.uid() AND public.mon_role() IS NOT NULL
              AND (categorie = 'libre' OR public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique'])));
DROP POLICY IF EXISTS "Conversations : mise à jour" ON public.conversations;
CREATE POLICY "Conversations : mise à jour" ON public.conversations FOR UPDATE TO authenticated
  USING (public.est_admin_conv(id)) WITH CHECK (public.est_admin_conv(id));
DROP POLICY IF EXISTS "Conversations : suppression" ON public.conversations;
CREATE POLICY "Conversations : suppression" ON public.conversations FOR DELETE TO authenticated
  USING (cree_par = auth.uid() OR public.a_role(ARRAY['dg']));

DROP POLICY IF EXISTS "Membres : ajout par le créateur" ON public.conversation_membres;
DROP POLICY IF EXISTS "Membres : ajout" ON public.conversation_membres;
CREATE POLICY "Membres : ajout" ON public.conversation_membres FOR INSERT TO authenticated
  WITH CHECK (public.est_admin_conv(conversation_id));
DROP POLICY IF EXISTS "Membres : lecture des messages" ON public.conversation_membres;
DROP POLICY IF EXISTS "Membres : mise à jour" ON public.conversation_membres;
CREATE POLICY "Membres : mise à jour" ON public.conversation_membres FOR UPDATE TO authenticated
  USING (profil_id = auth.uid() OR public.est_admin_conv(conversation_id))
  WITH CHECK (profil_id = auth.uid() OR public.est_admin_conv(conversation_id));
DROP POLICY IF EXISTS "Membres : quitter" ON public.conversation_membres;
CREATE POLICY "Membres : quitter" ON public.conversation_membres FOR DELETE TO authenticated
  USING (profil_id = auth.uid() OR public.est_admin_conv(conversation_id));

-- Un membre ne peut pas se nommer lui-même administrateur
CREATE OR REPLACE FUNCTION public.proteger_membre() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.role IS DISTINCT FROM OLD.role AND NOT public.est_admin_conv(NEW.conversation_id) THEN
    NEW.role := OLD.role;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS conversation_membres_proteger ON public.conversation_membres;
CREATE TRIGGER conversation_membres_proteger BEFORE UPDATE ON public.conversation_membres
  FOR EACH ROW EXECUTE FUNCTION public.proteger_membre();

DROP POLICY IF EXISTS "Chat : envoi" ON public.chat_messages;
CREATE POLICY "Chat : envoi" ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND public.est_membre(conversation_id)
              AND (NOT (SELECT annonce FROM public.conversations WHERE id = conversation_id) OR public.est_admin_conv(conversation_id)));
DROP POLICY IF EXISTS "Chat : modifier ses messages" ON public.chat_messages;
CREATE POLICY "Chat : modifier ses messages" ON public.chat_messages FOR UPDATE TO authenticated
  USING (auteur_id = auth.uid() OR public.est_admin_conv(conversation_id))
  WITH CHECK (auteur_id = auth.uid() OR public.est_admin_conv(conversation_id));

-- Suppression « pour tout le monde » : le contenu est effacé
CREATE OR REPLACE FUNCTION public.proteger_message() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.id := OLD.id;
  NEW.conversation_id := OLD.conversation_id;
  NEW.auteur_id := OLD.auteur_id;
  NEW.created_at := OLD.created_at;
  IF NEW.supprime THEN
    NEW.contenu := '';
    NEW.fichier := NULL;
    NEW.reactions := '{}'::JSONB;
  ELSIF NEW.contenu IS DISTINCT FROM OLD.contenu THEN
    IF OLD.auteur_id <> auth.uid() THEN NEW.contenu := OLD.contenu; ELSE NEW.modifie_le := now(); END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS chat_messages_proteger ON public.chat_messages;
CREATE TRIGGER chat_messages_proteger BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.proteger_message();

-- Réagir à un message (emoji) : ajoute ou retire sa réaction
CREATE OR REPLACE FUNCTION public.reagir(p_message UUID, p_emoji TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conv UUID;
  v_r JSONB;
  v_avait BOOLEAN;
  v_moi TEXT := auth.uid()::TEXT;
BEGIN
  IF p_emoji IS NULL OR length(p_emoji) = 0 OR length(p_emoji) > 16 THEN RAISE EXCEPTION 'Réaction invalide.'; END IF;
  SELECT conversation_id, reactions INTO v_conv, v_r FROM public.chat_messages WHERE id = p_message AND NOT supprime FOR UPDATE;
  IF v_conv IS NULL OR NOT public.est_membre(v_conv) THEN RAISE EXCEPTION 'Message introuvable.'; END IF;
  v_avait := COALESCE((v_r -> p_emoji) ? v_moi, FALSE);
  -- Une seule réaction par personne : on retire d'abord la sienne partout
  SELECT COALESCE(jsonb_object_agg(t.k, t.liste), '{}'::JSONB) INTO v_r FROM (
    SELECT e.k, (SELECT COALESCE(jsonb_agg(x), '[]'::JSONB) FROM jsonb_array_elements_text(e.v) x WHERE x <> v_moi) AS liste
    FROM jsonb_each(v_r) e(k, v)
  ) t WHERE jsonb_array_length(t.liste) > 0;
  -- Cliquer sur sa propre réaction la retire ; sinon on l'ajoute
  IF NOT v_avait THEN
    v_r := v_r || jsonb_build_object(p_emoji, COALESCE(v_r -> p_emoji, '[]'::JSONB) || to_jsonb(v_moi));
  END IF;
  UPDATE public.chat_messages SET reactions = v_r WHERE id = p_message;
  RETURN v_r;
END $$;
GRANT EXECUTE ON FUNCTION public.reagir(UUID, TEXT) TO authenticated;

-- Annuaire : tous les membres validés de la plateforme, classés par catégorie
DROP FUNCTION IF EXISTS public.annuaire();
CREATE OR REPLACE FUNCTION public.annuaire()
RETURNS TABLE (id UUID, pseudo TEXT, prenom TEXT, nom TEXT, role TEXT, photo_path TEXT, photo_url TEXT, filiere TEXT, service TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.pseudo, p.prenom, p.nom, p.role, p.photo_path, p.photo_url,
         (SELECT f.nom FROM public.apprenants a JOIN public.filieres f ON f.id = a.filiere_id WHERE a.profil_id = p.id LIMIT 1),
         p.service
  FROM public.profils p
  WHERE p.statut = 'valide' AND public.mon_role() IS NOT NULL
  ORDER BY p.nom, p.prenom
$$;
GRANT EXECUTE ON FUNCTION public.annuaire() TO authenticated;

-- Groupes officiels (filière, personnel, administration…) : création et mise à jour des membres
CREATE OR REPLACE FUNCTION public.synchroniser_groupe(p_categorie TEXT, p_filiere UUID DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conv UUID;
  v_titre TEXT;
BEGIN
  IF NOT public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique']) THEN
    RAISE EXCEPTION 'Action réservée à l''administration.';
  END IF;
  v_titre := CASE p_categorie
    WHEN 'filiere' THEN 'Filière ' || (SELECT nom FROM public.filieres WHERE id = p_filiere)
    WHEN 'personnel' THEN 'Tout le personnel'
    WHEN 'administration' THEN 'Administration & direction'
    WHEN 'fondateurs' THEN 'Fondateurs & direction'
    WHEN 'professeurs' THEN 'Corps enseignant'
    WHEN 'apprenants' THEN 'Tous les apprenants'
    WHEN 'tous' THEN 'CeFoPExD — toute la communauté'
    ELSE NULL END;
  IF v_titre IS NULL THEN RAISE EXCEPTION 'Catégorie de groupe inconnue.'; END IF;

  SELECT id INTO v_conv FROM public.conversations
    WHERE categorie = p_categorie AND COALESCE(filiere_id, '00000000-0000-0000-0000-000000000000'::UUID)
                                      = COALESCE(p_filiere, '00000000-0000-0000-0000-000000000000'::UUID);
  IF v_conv IS NULL THEN
    INSERT INTO public.conversations (titre, type, cree_par, categorie, filiere_id, annonce, description)
    VALUES (v_titre, 'groupe', auth.uid(), p_categorie, p_filiere, p_categorie IN ('tous', 'apprenants'),
            'Groupe officiel du CeFoPExD, mis à jour automatiquement.')
    RETURNING id INTO v_conv;
  END IF;

  INSERT INTO public.conversation_membres (conversation_id, profil_id, role)
  SELECT v_conv, x.id, CASE WHEN x.id = auth.uid() OR x.role IN ('dg', 'admin') THEN 'admin' ELSE 'membre' END
  FROM (
    SELECT p.id, p.role FROM public.profils p WHERE p.statut = 'valide' AND (
      (p_categorie = 'personnel' AND p.role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'professeur', 'fondateur'))
      OR (p_categorie = 'administration' AND p.role IN ('dg', 'admin', 'secretaire', 'pedagogique', 'fondateur'))
      OR (p_categorie = 'fondateurs' AND p.role IN ('dg', 'fondateur'))
      OR (p_categorie = 'professeurs' AND p.role IN ('dg', 'pedagogique', 'professeur'))
      OR (p_categorie = 'apprenants' AND (p.role IN ('dg', 'admin', 'pedagogique') OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = p.id AND a.statut = 'actif')))
      OR (p_categorie = 'tous')
      OR (p_categorie = 'filiere' AND (p.role IN ('dg', 'pedagogique')
          OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = p.id AND a.filiere_id = p_filiere AND a.statut = 'actif')
          OR EXISTS (SELECT 1 FROM public.professeurs pr JOIN public.professeur_matieres pm ON pm.professeur_id = pr.id
                     JOIN public.matieres m ON m.id = pm.matiere_id WHERE pr.profil_id = p.id AND m.filiere_id = p_filiere)))
    )
    UNION SELECT auth.uid(), public.mon_role()
  ) x
  ON CONFLICT (conversation_id, profil_id) DO NOTHING;
  RETURN v_conv;
END $$;
GRANT EXECUTE ON FUNCTION public.synchroniser_groupe(TEXT, UUID) TO authenticated;

-- Appels audio et vidéo (salles LiveKit éphémères)
CREATE TABLE IF NOT EXISTS public.appels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'audio' CHECK (type IN ('audio', 'video')),
  salle TEXT NOT NULL UNIQUE DEFAULT ('appel-' || replace(gen_random_uuid()::TEXT, '-', '')),
  lance_par UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  statut TEXT NOT NULL DEFAULT 'sonnerie' CHECK (statut IN ('sonnerie', 'en_cours', 'termine', 'manque', 'refuse')),
  debut TIMESTAMPTZ NOT NULL DEFAULT now(),
  repondu_le TIMESTAMPTZ,
  fin TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS appels_conv_idx ON public.appels (conversation_id, debut DESC);
ALTER TABLE public.appels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Appels : lecture" ON public.appels;
CREATE POLICY "Appels : lecture" ON public.appels FOR SELECT TO authenticated USING (public.est_membre(conversation_id));
DROP POLICY IF EXISTS "Appels : lancer" ON public.appels;
CREATE POLICY "Appels : lancer" ON public.appels FOR INSERT TO authenticated
  WITH CHECK (lance_par = auth.uid() AND public.est_membre(conversation_id));
DROP POLICY IF EXISTS "Appels : répondre" ON public.appels;
CREATE POLICY "Appels : répondre" ON public.appels FOR UPDATE TO authenticated
  USING (public.est_membre(conversation_id)) WITH CHECK (public.est_membre(conversation_id));

-- Fin d'appel : une ligne « appel » apparaît dans la discussion
CREATE OR REPLACE FUNCTION public.journal_appel() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_duree INT;
BEGIN
  IF NEW.statut = 'en_cours' AND OLD.statut = 'sonnerie' AND NEW.repondu_le IS NULL THEN
    NEW.repondu_le := now();
  END IF;
  IF NEW.statut IN ('termine', 'manque', 'refuse') AND OLD.statut IN ('sonnerie', 'en_cours') THEN
    NEW.fin := COALESCE(NEW.fin, now());
    v_duree := CASE WHEN NEW.repondu_le IS NULL THEN 0 ELSE floor(extract(epoch FROM (NEW.fin - NEW.repondu_le)))::INT END;
    INSERT INTO public.chat_messages (conversation_id, auteur_id, type, contenu, fichier)
    VALUES (NEW.conversation_id, NEW.lance_par, 'appel',
      CASE WHEN NEW.repondu_le IS NULL THEN
             CASE NEW.type WHEN 'video' THEN 'Appel vidéo manqué' ELSE 'Appel vocal manqué' END
           ELSE CASE NEW.type WHEN 'video' THEN 'Appel vidéo' ELSE 'Appel vocal' END END,
      jsonb_build_object('duree', v_duree, 'appel', NEW.type));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS appels_journal ON public.appels;
CREATE TRIGGER appels_journal BEFORE UPDATE ON public.appels
  FOR EACH ROW EXECUTE FUNCTION public.journal_appel();

-- -------------------------------------------------------------
-- 5. STOCKAGE DE SECOURS (si Cloudflare R2 n'est pas configuré)
--    conversation/<id>/<auteur>/<fichier> ou session/<id>/<auteur>/<fichier>
-- -------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('messagerie', 'messagerie', FALSE, 52428800)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.acces_fichier_partage(p_chemin TEXT, p_ecriture BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parts TEXT[] := string_to_array(p_chemin, '/');
  v_id UUID;
BEGIN
  IF array_length(v_parts, 1) < 4 THEN RETURN FALSE; END IF;
  BEGIN
    v_id := v_parts[2]::UUID;
  EXCEPTION WHEN others THEN
    RETURN FALSE;
  END;
  IF p_ecriture AND v_parts[3] <> auth.uid()::TEXT THEN RETURN FALSE; END IF;
  IF v_parts[1] = 'conversation' THEN RETURN public.est_membre(v_id); END IF;
  IF v_parts[1] = 'session' THEN
    RETURN CASE WHEN p_ecriture THEN public.acces_session(v_id) = 'animateur'
                ELSE public.acces_session(v_id) IN ('animateur', 'participant') END;
  END IF;
  RETURN FALSE;
END $$;
GRANT EXECUTE ON FUNCTION public.acces_fichier_partage(TEXT, BOOLEAN) TO authenticated;

DROP POLICY IF EXISTS "Messagerie : dépôt" ON storage.objects;
CREATE POLICY "Messagerie : dépôt" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'messagerie' AND public.acces_fichier_partage(name, TRUE));
DROP POLICY IF EXISTS "Messagerie : lecture" ON storage.objects;
CREATE POLICY "Messagerie : lecture" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'messagerie' AND public.acces_fichier_partage(name, FALSE));

-- -------------------------------------------------------------
-- 6. TEMPS RÉEL ET JOURNAL
-- -------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['pointages', 'appels', 'conversation_membres', 'sessions_live'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
-- Les mises à jour (réactions, suppressions) doivent aussi être diffusées avec la ligne complète
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_membres REPLICA IDENTITY FULL;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['pointage_reglages', 'sessions_live', 'cles_acces', 'session_participants'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_journal', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION public.journaliser()', t || '_journal', t);
  END LOOP;
END $$;

-- Les animateurs lancent et arrêtent l'enregistrement de leurs sessions
DROP POLICY IF EXISTS "Enregistrements : animateurs" ON public.session_enregistrements;
CREATE POLICY "Enregistrements : animateurs" ON public.session_enregistrements FOR ALL TO authenticated
  USING (public.acces_session(session_id) = 'animateur') WITH CHECK (public.acces_session(session_id) = 'animateur');

-- L'administration range chaque membre du personnel dans son service
CREATE OR REPLACE FUNCTION public.definir_service(p_profil UUID, p_service TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.peut_gerer_pointage() THEN RAISE EXCEPTION 'Action réservée à la direction et à l''administration.'; END IF;
  UPDATE public.profils SET service = NULLIF(trim(p_service), '') WHERE id = p_profil;
END $$;
GRANT EXECUTE ON FUNCTION public.definir_service(UUID, TEXT) TO authenticated;

-- Nom de l'animateur recopié dans la session (les apprenants ne lisent pas les profils)
ALTER TABLE public.sessions_live ADD COLUMN IF NOT EXISTS animateur_nom TEXT;
CREATE OR REPLACE FUNCTION public.nommer_animateur() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT NULLIF(trim(COALESCE(prenom, '') || ' ' || COALESCE(nom, '')), '') INTO NEW.animateur_nom
  FROM public.profils WHERE id = NEW.animateur_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sessions_live_nommer ON public.sessions_live;
CREATE TRIGGER sessions_live_nommer BEFORE INSERT OR UPDATE OF animateur_id ON public.sessions_live
  FOR EACH ROW EXECUTE FUNCTION public.nommer_animateur();
