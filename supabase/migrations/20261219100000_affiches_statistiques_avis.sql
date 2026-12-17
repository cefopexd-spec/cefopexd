-- =============================================
-- 1. AFFICHES DE POINTAGE À IMPRIMER (QR fixe, une affiche personnel, une affiche apprenants)
-- 2. ALERTE À LA DIRECTION À CHAQUE POINTAGE
-- 3. STATISTIQUES DE FRÉQUENTATION DU SITE ET DES LOGICIELS
-- 4. AVIS ET COMMENTAIRES
-- =============================================

-- ---------- 1. Affiches ----------
ALTER TABLE public.pointage_reglages
  ADD COLUMN IF NOT EXISTS version_affiche INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS affiches_actives BOOLEAN NOT NULL DEFAULT TRUE;

-- Jeton imprimé sur l'affiche : AFF.<P|A>.<version>.<signature>
CREATE OR REPLACE FUNCTION public.jeton_affiche(p_categorie TEXT) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cat TEXT := CASE WHEN p_categorie = 'apprenant' THEN 'A' ELSE 'P' END;
  v_version INT;
BEGIN
  IF NOT public.peut_voir_pointage() THEN RAISE EXCEPTION 'Accès refusé.'; END IF;
  SELECT version_affiche INTO v_version FROM public.pointage_reglages WHERE id = 1;
  RETURN 'AFF.' || v_cat || '.' || v_version || '.' || public.signature_pointage('affiche:' || v_cat || ':' || v_version);
END $$;
GRANT EXECUTE ON FUNCTION public.jeton_affiche(TEXT) TO authenticated;

-- Renouveler les affiches : les anciennes ne fonctionnent plus (affiche volée, photographiée…)
CREATE OR REPLACE FUNCTION public.renouveler_affiches() RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v INT;
BEGIN
  IF NOT public.peut_gerer_pointage() THEN RAISE EXCEPTION 'Réservé à la direction.'; END IF;
  UPDATE public.pointage_reglages SET version_affiche = version_affiche + 1, updated_at = now() WHERE id = 1 RETURNING version_affiche INTO v;
  RETURN v;
END $$;
GRANT EXECUTE ON FUNCTION public.renouveler_affiches() TO authenticated;

-- Pointer : QR de la borne (tournant) ou QR de l'affiche (fixe, propre à la catégorie)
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

  v_personnel := public.est_personnel() OR v_role IN ('dg', 'fondateur', 'comptable', 'surveillant', 'webmaster');
  IF v_affiche = 'A' AND v_personnel THEN
    RAISE EXCEPTION 'Cette affiche est réservée aux apprenants : le personnel pointe sur l''affiche « Personnel ».';
  END IF;
  IF v_personnel THEN
    RETURN public.enregistrer_pointage(auth.uid(), NULL, CASE WHEN v_affiche IS NULL THEN 'qr' ELSE 'qr' END, p_lat, p_lng, left(coalesce(CASE WHEN v_affiche IS NOT NULL THEN 'Affiche · ' END, '') || coalesce(p_appareil, ''), 200));
  END IF;
  IF v_affiche = 'P' THEN
    RAISE EXCEPTION 'Cette affiche est réservée au personnel : les apprenants pointent sur l''affiche « Apprenants ».';
  END IF;
  SELECT id INTO v_apprenant FROM public.apprenants WHERE profil_id = auth.uid() AND statut = 'actif' LIMIT 1;
  IF v_apprenant IS NULL THEN
    RAISE EXCEPTION 'Votre compte n''est rattaché ni au personnel ni à un dossier apprenant actif. Adressez-vous au secrétariat.';
  END IF;
  RETURN public.enregistrer_pointage(auth.uid(), v_apprenant, 'qr', p_lat, p_lng, left(coalesce(CASE WHEN v_affiche IS NOT NULL THEN 'Affiche · ' END, '') || coalesce(p_appareil, ''), 200));
END $$;
GRANT EXECUTE ON FUNCTION public.pointer(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;

-- ---------- 2. Alerte à la direction à chaque arrivée / départ ----------
CREATE OR REPLACE FUNCTION public.alerter_pointage() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_nom TEXT;
  v_detail TEXT;
  v_quoi TEXT;
  v_heure TIMESTAMPTZ;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.arrivee IS NOT NULL THEN
    v_quoi := 'Arrivée'; v_heure := NEW.arrivee;
  ELSIF TG_OP = 'UPDATE' AND NEW.depart IS NOT NULL AND OLD.depart IS DISTINCT FROM NEW.depart THEN
    v_quoi := 'Départ'; v_heure := NEW.depart;
  ELSIF TG_OP = 'UPDATE' AND NEW.arrivee IS NOT NULL AND OLD.arrivee IS NULL THEN
    v_quoi := 'Arrivée'; v_heure := NEW.arrivee;
  ELSE
    RETURN NEW;
  END IF;
  IF coalesce(NEW.methode_arrivee, '') = 'manuel' AND v_quoi = 'Arrivée' THEN RETURN NEW; END IF;

  IF NEW.apprenant_id IS NOT NULL THEN
    SELECT trim(coalesce(a.prenom, '') || ' ' || coalesce(a.nom, '')),
           'Apprenant' || coalesce(' · ' || a.matricule, '') || coalesce(' · ' || f.nom, '')
      INTO v_nom, v_detail
    FROM public.apprenants a LEFT JOIN public.filieres f ON f.id = a.filiere_id WHERE a.id = NEW.apprenant_id;
  ELSE
    SELECT trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')),
           'Personnel · ' || p.role || coalesce(' · ' || p.telephone, '')
      INTO v_nom, v_detail
    FROM public.profils p WHERE p.id = NEW.profil_id;
  END IF;

  INSERT INTO public.notifications (destinataire_id, titre, message, lien)
  SELECT d.id,
         v_quoi || ' : ' || coalesce(nullif(v_nom, ''), 'Membre') || ' à ' || to_char(v_heure AT TIME ZONE 'Africa/Lome', 'HH24:MI'),
         v_detail || ' · le ' || to_char(v_heure AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY')
           || CASE WHEN v_quoi = 'Arrivée' AND NEW.retard_min > 0 THEN ' · retard de ' || NEW.retard_min || ' min' ELSE '' END
           || CASE WHEN v_quoi = 'Départ' AND NEW.depart_anticipe THEN ' · départ anticipé' ELSE '' END,
         '/gestion/pointage/personne/' || NEW.personne_id
  FROM public.profils d
  WHERE d.statut = 'valide' AND d.role IN ('dg', 'admin') AND d.id IS DISTINCT FROM NEW.profil_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pointages_alerter ON public.pointages;
CREATE TRIGGER pointages_alerter AFTER INSERT OR UPDATE OF arrivee, depart ON public.pointages
  FOR EACH ROW EXECUTE FUNCTION public.alerter_pointage();

-- ---------- 3. Fréquentation ----------
-- La table existe depuis 2026-10 (chemin, jour) : on l'enrichit
ALTER TABLE public.visites
  ADD COLUMN IF NOT EXISTS visiteur TEXT,              -- identifiant anonyme de l'appareil
  ADD COLUMN IF NOT EXISTS profil_id UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS categorie TEXT NOT NULL DEFAULT 'visiteur', -- visiteur, apprenant, personnel, parent, membre
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'web',         -- web, application (installée), android, bureau
  ADD COLUMN IF NOT EXISTS appareil TEXT,                               -- mobile, tablette, ordinateur
  ADD COLUMN IF NOT EXISTS referent TEXT;
CREATE INDEX IF NOT EXISTS visites_jour_cat_idx ON public.visites (jour, categorie);
CREATE INDEX IF NOT EXISTS visites_visiteur_idx ON public.visites (visiteur, jour);
-- Les visites passent désormais par la fonction enregistrer_visite (dédoublonnage, catégorie)
DROP POLICY IF EXISTS "Visites : enregistrement" ON public.visites;
DROP POLICY IF EXISTS "Visites : DG" ON public.visites;

CREATE TABLE IF NOT EXISTS public.logiciel_evenements (
  id BIGSERIAL PRIMARY KEY,
  moment TIMESTAMPTZ NOT NULL DEFAULT now(),
  logiciel TEXT NOT NULL,             -- cefopexd-live, cefopexd (application du site)
  plateforme TEXT NOT NULL,           -- windows, android, linux, chromebook, mac, iphone, web
  type TEXT NOT NULL CHECK (type IN ('telechargement', 'installation', 'ouverture')),
  visiteur TEXT,
  profil_id UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  version TEXT
);
CREATE INDEX IF NOT EXISTS logiciel_evenements_idx ON public.logiciel_evenements (logiciel, type, moment);
ALTER TABLE public.logiciel_evenements ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.peut_voir_statistiques() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'fondateur', 'admin', 'webmaster'])
$$;
DROP POLICY IF EXISTS "Visites : direction" ON public.visites;
CREATE POLICY "Visites : direction" ON public.visites FOR SELECT TO authenticated USING (public.peut_voir_statistiques());
DROP POLICY IF EXISTS "Logiciels : direction" ON public.logiciel_evenements;
CREATE POLICY "Logiciels : direction" ON public.logiciel_evenements FOR SELECT TO authenticated USING (public.peut_voir_statistiques());

-- Catégorie de la personne connectée (visiteur sans compte sinon)
CREATE OR REPLACE FUNCTION public.categorie_visiteur() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'visiteur'
    WHEN public.mon_role() IS NULL THEN 'visiteur'
    WHEN public.mon_role() IN ('dg', 'fondateur', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster') THEN 'personnel'
    WHEN public.mon_role() = 'apprenant' OR EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = auth.uid() AND a.statut = 'actif') THEN 'apprenant'
    WHEN public.mon_role() = 'parent' THEN 'parent'
    ELSE 'membre'
  END
$$;

CREATE OR REPLACE FUNCTION public.enregistrer_visite(p_visiteur TEXT, p_chemin TEXT, p_source TEXT, p_appareil TEXT, p_referent TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_visiteur IS NULL OR length(p_visiteur) NOT BETWEEN 8 AND 64 OR p_chemin IS NULL OR left(p_chemin, 1) <> '/' THEN RETURN; END IF;
  -- Même appareil, même page, moins de 10 minutes : on ne compte qu'une fois
  IF EXISTS (SELECT 1 FROM public.visites WHERE visiteur = p_visiteur AND chemin = left(p_chemin, 200)
             AND created_at > now() - INTERVAL '10 minutes') THEN RETURN; END IF;
  INSERT INTO public.visites (jour, visiteur, profil_id, categorie, chemin, source, appareil, referent)
  VALUES ((now() AT TIME ZONE 'Africa/Lome')::DATE, p_visiteur, auth.uid(), public.categorie_visiteur(), left(p_chemin, 200),
          CASE WHEN p_source IN ('web', 'application', 'android', 'bureau') THEN p_source ELSE 'web' END,
          CASE WHEN p_appareil IN ('mobile', 'tablette', 'ordinateur') THEN p_appareil ELSE NULL END,
          left(nullif(p_referent, ''), 120));
END $$;
REVOKE ALL ON FUNCTION public.enregistrer_visite(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enregistrer_visite(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.enregistrer_evenement_logiciel(p_logiciel TEXT, p_plateforme TEXT, p_type TEXT, p_visiteur TEXT, p_version TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_logiciel NOT IN ('cefopexd-live', 'cefopexd') OR p_type NOT IN ('telechargement', 'installation', 'ouverture')
     OR p_plateforme NOT IN ('windows', 'android', 'linux', 'chromebook', 'mac', 'iphone', 'web') THEN RETURN; END IF;
  -- Une installation par appareil ; une ouverture par appareil et par heure
  IF p_type = 'installation' AND p_visiteur IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.logiciel_evenements WHERE visiteur = p_visiteur AND logiciel = p_logiciel AND type = 'installation') THEN RETURN; END IF;
  IF p_type = 'ouverture' AND p_visiteur IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.logiciel_evenements WHERE visiteur = p_visiteur AND logiciel = p_logiciel AND type = 'ouverture'
       AND moment > now() - INTERVAL '1 hour') THEN RETURN; END IF;
  INSERT INTO public.logiciel_evenements (logiciel, plateforme, type, visiteur, profil_id, version)
  VALUES (p_logiciel, p_plateforme, p_type, left(p_visiteur, 64), auth.uid(), left(p_version, 20));
END $$;
REVOKE ALL ON FUNCTION public.enregistrer_evenement_logiciel(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enregistrer_evenement_logiciel(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Tableau de bord : tout en un seul appel (direction uniquement)
CREATE OR REPLACE FUNCTION public.statistiques_site(p_jours INT DEFAULT 30) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_debut DATE := (now() AT TIME ZONE 'Africa/Lome')::DATE - greatest(1, least(p_jours, 365)) + 1;
  v_aujourdhui DATE := (now() AT TIME ZONE 'Africa/Lome')::DATE;
BEGIN
  IF NOT public.peut_voir_statistiques() THEN RAISE EXCEPTION 'Réservé à la direction.'; END IF;
  RETURN jsonb_build_object(
    'debut', v_debut,
    'aujourdhui', (SELECT jsonb_build_object(
        'visites', count(*), 'visiteurs', count(DISTINCT visiteur),
        'apprenants', count(DISTINCT visiteur) FILTER (WHERE categorie = 'apprenant'),
        'personnel', count(DISTINCT visiteur) FILTER (WHERE categorie = 'personnel'),
        'public', count(DISTINCT visiteur) FILTER (WHERE categorie = 'visiteur'))
      FROM public.visites WHERE jour = v_aujourdhui),
    'periode', (SELECT jsonb_build_object(
        'visites', count(*), 'visiteurs', count(DISTINCT visiteur), 'connectes', count(DISTINCT profil_id))
      FROM public.visites WHERE jour >= v_debut),
    'par_jour', (SELECT coalesce(jsonb_agg(x ORDER BY x.jour), '[]') FROM (
        SELECT jour, count(DISTINCT visiteur) FILTER (WHERE categorie = 'visiteur') AS public,
               count(DISTINCT visiteur) FILTER (WHERE categorie = 'apprenant') AS apprenants,
               count(DISTINCT visiteur) FILTER (WHERE categorie = 'personnel') AS personnel,
               count(DISTINCT visiteur) FILTER (WHERE categorie IN ('parent', 'membre')) AS autres,
               count(*) AS pages
        FROM public.visites WHERE jour >= v_debut GROUP BY jour) x),
    'pages', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT chemin, count(*) AS vues, count(DISTINCT visiteur) AS visiteurs
        FROM public.visites WHERE jour >= v_debut GROUP BY chemin ORDER BY count(*) DESC LIMIT 15) x),
    'sources', (SELECT coalesce(jsonb_object_agg(source, n), '{}') FROM (
        SELECT source, count(DISTINCT visiteur) AS n FROM public.visites WHERE jour >= v_debut GROUP BY source) x),
    'appareils', (SELECT coalesce(jsonb_object_agg(coalesce(appareil, 'inconnu'), n), '{}') FROM (
        SELECT appareil, count(DISTINCT visiteur) AS n FROM public.visites WHERE jour >= v_debut GROUP BY appareil) x),
    'utilisateurs', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT v.profil_id, trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')) AS nom, p.role, v.categorie,
               count(*) AS pages, count(DISTINCT v.jour) AS jours, max(v.created_at) AS derniere
        FROM public.visites v JOIN public.profils p ON p.id = v.profil_id
        WHERE v.jour >= v_debut AND v.categorie = 'personnel'
        GROUP BY v.profil_id, p.prenom, p.nom, p.role, v.categorie ORDER BY max(v.created_at) DESC LIMIT 50) x),
    'logiciels', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
        SELECT logiciel, plateforme,
               count(*) FILTER (WHERE type = 'telechargement') AS telechargements,
               count(*) FILTER (WHERE type = 'installation') AS installations,
               count(DISTINCT visiteur) FILTER (WHERE type = 'ouverture' AND moment >= v_debut) AS utilisateurs
        FROM public.logiciel_evenements GROUP BY logiciel, plateforme ORDER BY logiciel, plateforme) x),
    'avis', (SELECT jsonb_build_object('total', count(*), 'moyenne', round(avg(note)::NUMERIC, 2),
               'nouveaux', count(*) FILTER (WHERE created_at >= v_debut))
      FROM public.avis WHERE statut <> 'supprime')
  );
END $$;
GRANT EXECUTE ON FUNCTION public.statistiques_site(INT) TO authenticated;

-- ---------- 4. Avis et commentaires ----------
CREATE TABLE IF NOT EXISTS public.avis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  profil_id UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  nom TEXT NOT NULL CHECK (length(nom) BETWEEN 2 AND 80),
  qualite TEXT,                        -- apprenant, parent, ancien, visiteur, entreprise…
  cible TEXT NOT NULL DEFAULT 'site' CHECK (cible IN ('site', 'application', 'cefopexd-live', 'formation', 'centre')),
  note INT NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire TEXT CHECK (commentaire IS NULL OR length(commentaire) <= 2000),
  statut TEXT NOT NULL DEFAULT 'publie' CHECK (statut IN ('publie', 'masque', 'supprime')),
  reponse TEXT CHECK (reponse IS NULL OR length(reponse) <= 2000),
  repondu_le TIMESTAMPTZ,
  visiteur TEXT
);
CREATE INDEX IF NOT EXISTS avis_statut_idx ON public.avis (statut, created_at DESC);
ALTER TABLE public.avis ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Avis : lecture publique" ON public.avis;
CREATE POLICY "Avis : lecture publique" ON public.avis FOR SELECT TO anon, authenticated
  USING (statut = 'publie' OR public.peut_voir_statistiques());
DROP POLICY IF EXISTS "Avis : modération" ON public.avis;
CREATE POLICY "Avis : modération" ON public.avis FOR UPDATE TO authenticated
  USING (public.peut_voir_statistiques()) WITH CHECK (public.peut_voir_statistiques());

CREATE OR REPLACE FUNCTION public.donner_avis(p_nom TEXT, p_qualite TEXT, p_cible TEXT, p_note INT, p_commentaire TEXT, p_visiteur TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID;
  v_nom TEXT := trim(coalesce(p_nom, ''));
BEGIN
  IF length(v_nom) < 2 THEN RAISE EXCEPTION 'Indiquez votre nom.'; END IF;
  IF p_note IS NULL OR p_note NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Choisissez une note de 1 à 5 étoiles.'; END IF;
  -- Anti-abus : 3 avis par appareil et par jour
  IF (SELECT count(*) FROM public.avis WHERE created_at > now() - INTERVAL '1 day'
      AND ((p_visiteur IS NOT NULL AND visiteur = p_visiteur) OR (auth.uid() IS NOT NULL AND profil_id = auth.uid()))) >= 3 THEN
    RAISE EXCEPTION 'Merci ! Vous avez déjà donné plusieurs avis aujourd''hui.';
  END IF;
  INSERT INTO public.avis (profil_id, nom, qualite, cible, note, commentaire, visiteur)
  VALUES (auth.uid(), left(v_nom, 80), left(nullif(trim(p_qualite), ''), 60),
          CASE WHEN p_cible IN ('site', 'application', 'cefopexd-live', 'formation', 'centre') THEN p_cible ELSE 'site' END,
          p_note, left(nullif(trim(p_commentaire), ''), 2000), left(p_visiteur, 64))
  RETURNING id INTO v_id;
  INSERT INTO public.notifications (destinataire_id, titre, message, lien)
  SELECT d.id, 'Nouvel avis : ' || repeat('★', p_note) || repeat('☆', 5 - p_note) || ' — ' || left(v_nom, 40),
         left(coalesce(nullif(trim(p_commentaire), ''), 'Sans commentaire'), 160), '/gestion/avis'
  FROM public.profils d WHERE d.statut = 'valide' AND d.role IN ('dg', 'admin', 'webmaster');
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.donner_avis(TEXT, TEXT, TEXT, INT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.donner_avis(TEXT, TEXT, TEXT, INT, TEXT, TEXT) TO anon, authenticated;

-- Résumé public (note moyenne affichée sur le site)
CREATE OR REPLACE FUNCTION public.resume_avis() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('total', count(*), 'moyenne', coalesce(round(avg(note)::NUMERIC, 1), 0),
    'repartition', jsonb_build_object('5', count(*) FILTER (WHERE note = 5), '4', count(*) FILTER (WHERE note = 4),
      '3', count(*) FILTER (WHERE note = 3), '2', count(*) FILTER (WHERE note = 2), '1', count(*) FILTER (WHERE note = 1)))
  FROM public.avis WHERE statut = 'publie'
$$;
GRANT EXECUTE ON FUNCTION public.resume_avis() TO anon, authenticated;
