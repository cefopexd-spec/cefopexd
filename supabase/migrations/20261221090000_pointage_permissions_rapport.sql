-- =============================================================
-- POINTAGE : circuit des permissions, justificatifs et rapport quotidien du DG (21 h)
--  - apprenants (et parents)            → Directeur des études (responsable pédagogique)
--  - personnel et professeurs           → Responsable des ressources humaines (désigné par le DG ; à défaut, le RAF)
--  - direction et responsables de service → Directeur Général
--  Le DG peut toujours décider. Chaque soir à 21 h (heure de Lomé), le rapport de la journée
--  est enregistré et le DG est notifié.
-- =============================================================

-- -------------------------------------------------------------
-- 1. RESPONSABLE DES RESSOURCES HUMAINES (désigné dans les réglages)
-- -------------------------------------------------------------
ALTER TABLE public.pointage_reglages ADD COLUMN IF NOT EXISTS responsable_rh UUID REFERENCES public.profils (id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.est_responsable_rh() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.mon_role() IS NOT NULL AND COALESCE(
    (SELECT r.responsable_rh = auth.uid() FROM public.pointage_reglages r WHERE r.id = 1 AND r.responsable_rh IS NOT NULL),
    public.a_role(ARRAY['admin']))
$$;
GRANT EXECUTE ON FUNCTION public.est_responsable_rh() TO authenticated;

-- -------------------------------------------------------------
-- 2. CIRCUIT DE VALIDATION DE CHAQUE DEMANDE
-- -------------------------------------------------------------
ALTER TABLE public.demandes ADD COLUMN IF NOT EXISTS circuit TEXT;
ALTER TABLE public.demandes DROP CONSTRAINT IF EXISTS demandes_circuit_check;
ALTER TABLE public.demandes ADD CONSTRAINT demandes_circuit_check CHECK (circuit IN ('pedagogique', 'rh', 'dg'));

CREATE OR REPLACE FUNCTION public.circuit_demande(p_demandeur UUID, p_apprenant UUID) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_apprenant IS NOT NULL THEN 'pedagogique'
    WHEN p.role IN ('apprenant', 'parent', 'candidat', 'membre', 'visiteur') THEN 'pedagogique'
    WHEN p.role IN ('pedagogique', 'admin', 'dg', 'fondateur', 'principal')
         OR p.id = (SELECT responsable_rh FROM public.pointage_reglages WHERE id = 1) THEN 'dg'
    WHEN p.role IS NULL THEN 'dg'
    ELSE 'rh' END
  FROM (SELECT p_demandeur AS uid) x LEFT JOIN public.profils p ON p.id = x.uid
$$;

CREATE OR REPLACE FUNCTION public.peut_traiter_demande(p_circuit TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg'])
      OR (p_circuit = 'pedagogique' AND public.a_role(ARRAY['pedagogique']))
      OR (p_circuit = 'rh' AND public.est_responsable_rh())
$$;
GRANT EXECUTE ON FUNCTION public.peut_traiter_demande(TEXT) TO authenticated;

-- Le circuit est fixé au dépôt et ne peut plus être changé
CREATE OR REPLACE FUNCTION public.fixer_circuit_demande() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.circuit := public.circuit_demande(NEW.demandeur_id, NEW.apprenant_id);
  ELSE
    NEW.circuit := COALESCE(OLD.circuit, public.circuit_demande(NEW.demandeur_id, NEW.apprenant_id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS demandes_circuit ON public.demandes;
CREATE TRIGGER demandes_circuit BEFORE INSERT OR UPDATE ON public.demandes
  FOR EACH ROW EXECUTE FUNCTION public.fixer_circuit_demande();

UPDATE public.demandes SET circuit = public.circuit_demande(demandeur_id, apprenant_id) WHERE circuit IS NULL;

DROP POLICY IF EXISTS "Demandes : lecture" ON public.demandes;
CREATE POLICY "Demandes : lecture" ON public.demandes FOR SELECT TO authenticated
  USING (demandeur_id = auth.uid()
         OR public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique', 'surveillant'])
         OR public.est_responsable_rh());
DROP POLICY IF EXISTS "Demandes : traitement" ON public.demandes;
CREATE POLICY "Demandes : traitement" ON public.demandes FOR UPDATE TO authenticated
  USING (public.peut_traiter_demande(circuit)) WITH CHECK (public.peut_traiter_demande(circuit));

-- Nouvelle demande : prévenir celui qui doit la valider
CREATE OR REPLACE FUNCTION public.notifier_demande() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_nom TEXT;
  v_titre TEXT;
  v_rh UUID;
BEGIN
  SELECT trim(COALESCE(prenom, '') || ' ' || COALESCE(nom, '')) INTO v_nom FROM public.profils WHERE id = NEW.demandeur_id;
  v_titre := 'Demande à valider : ' || NEW.type || ' — ' || COALESCE(NULLIF(v_nom, ''), 'un membre');
  IF NEW.circuit = 'pedagogique' THEN
    PERFORM public.notifier_roles(ARRAY['pedagogique'], v_titre, NEW.motif, '/gestion/demandes');
  ELSIF NEW.circuit = 'rh' THEN
    SELECT responsable_rh INTO v_rh FROM public.pointage_reglages WHERE id = 1;
    IF v_rh IS NOT NULL THEN
      PERFORM public.notifier_profil(v_rh, v_titre, NEW.motif, '/gestion/demandes');
    ELSE
      PERFORM public.notifier_roles(ARRAY['admin'], v_titre, NEW.motif, '/gestion/demandes');
    END IF;
  ELSE
    PERFORM public.notifier_roles(ARRAY['dg'], v_titre, NEW.motif, '/gestion/demandes');
  END IF;
  RETURN NEW;
END $$;

-- Justificatifs : visibles par ceux qui valident la demande
DROP POLICY IF EXISTS "Documents : justificatifs des demandes" ON public.documents;
CREATE POLICY "Documents : justificatifs des demandes" ON public.documents FOR SELECT TO authenticated
  USING (demande_id IS NOT NULL AND (
    public.a_role(ARRAY['pedagogique', 'surveillant'])
    OR EXISTS (SELECT 1 FROM public.demandes d WHERE d.id = demande_id AND public.peut_traiter_demande(d.circuit))));
DROP POLICY IF EXISTS "Justificatifs : lecture" ON storage.objects;
CREATE POLICY "Justificatifs : lecture" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[2] = 'justificatifs'
         AND (public.a_role(ARRAY['pedagogique', 'surveillant']) OR public.est_responsable_rh()));

-- -------------------------------------------------------------
-- 3. SITUATION JOUR PAR JOUR : aussi calculable par le rapport automatique du soir
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.statuts_pointage(p_debut DATE, p_fin DATE, p_categorie TEXT, p_personne UUID DEFAULT NULL)
RETURNS TABLE (
  personne_id UUID, categorie TEXT, profil_id UUID, apprenant_id UUID, nom TEXT, prenom TEXT, matricule TEXT,
  role TEXT, service TEXT, filiere_id UUID, filiere TEXT, departement TEXT, jour DATE,
  arrivee TIMESTAMPTZ, depart TIMESTAMPTZ, heure_prevue TIME, retard_min INT, depart_anticipe BOOLEAN,
  methode TEXT, statut TEXT, motif TEXT, pointage_id UUID
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (SELECT * FROM public.pointage_reglages WHERE id = 1),
  autorise AS (
    SELECT public.peut_voir_pointage() OR current_setting('cefopexd.rapport', TRUE) = 'on' AS tout
  ),
  personnes AS (
    SELECT p.id AS personne_id, 'personnel'::TEXT AS categorie, p.id AS profil_id, NULL::UUID AS apprenant_id,
           p.nom, p.prenom, NULL::TEXT AS matricule, p.role, p.service, NULL::UUID AS filiere_id,
           NULL::TEXT AS filiere, NULL::TEXT AS departement,
           (SELECT heure_debut_personnel FROM r) AS debut
    FROM public.profils p
    WHERE p_categorie IN ('personnel', 'tous') AND p.statut = 'valide'
      AND p.role IN ('dg', 'fondateur', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster')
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

-- -------------------------------------------------------------
-- 4. RAPPORT DE LA JOURNÉE (enregistré chaque soir, consultable par jour, semaine, mois, année)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.peut_voir_rapport_pointage() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'admin', 'pedagogique']) OR public.est_responsable_rh()
$$;
GRANT EXECUTE ON FUNCTION public.peut_voir_rapport_pointage() TO authenticated;

CREATE TABLE IF NOT EXISTS public.rapports_pointage_jour (
  jour DATE PRIMARY KEY,
  donnees JSONB NOT NULL,
  genere_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.rapports_pointage_jour ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Rapports du jour : lecture" ON public.rapports_pointage_jour;
CREATE POLICY "Rapports du jour : lecture" ON public.rapports_pointage_jour FOR SELECT TO authenticated
  USING (public.peut_voir_rapport_pointage());

CREATE OR REPLACE FUNCTION public.calculer_rapport_pointage(p_jour DATE DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_jour DATE := COALESCE(p_jour, (now() AT TIME ZONE 'Africa/Lome')::DATE);
  v JSONB;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.peut_voir_rapport_pointage() THEN
    RAISE EXCEPTION 'Rapport réservé à la direction.';
  END IF;
  PERFORM set_config('cefopexd.rapport', 'on', TRUE);
  WITH s AS (SELECT * FROM public.statuts_pointage(v_jour, v_jour, 'tous')),
  st AS (
    SELECT categorie,
      count(*)::INT AS effectif,
      count(*) FILTER (WHERE statut IN ('present', 'retard'))::INT AS presents,
      count(*) FILTER (WHERE statut = 'retard')::INT AS retards,
      COALESCE(sum(retard_min) FILTER (WHERE statut = 'retard'), 0)::INT AS minutes_retard,
      count(*) FILTER (WHERE statut = 'absent')::INT AS absents,
      count(*) FILTER (WHERE statut = 'permission')::INT AS permissions,
      count(*) FILTER (WHERE statut = 'attendu')::INT AS attendus,
      count(*) FILTER (WHERE statut = 'repos')::INT AS repos,
      count(*) FILTER (WHERE depart IS NOT NULL)::INT AS departs,
      count(*) FILTER (WHERE depart_anticipe)::INT AS departs_anticipes
    FROM s GROUP BY categorie
  ),
  d AS (
    SELECT * FROM public.demandes
    WHERE (created_at AT TIME ZONE 'Africa/Lome')::DATE = v_jour OR (traite_le AT TIME ZONE 'Africa/Lome')::DATE = v_jour
  )
  SELECT jsonb_build_object(
    'jour', v_jour,
    'ouvre', extract(isodow FROM v_jour)::INT = ANY ((SELECT jours FROM public.pointage_reglages WHERE id = 1)::INT[]),
    'personnel', COALESCE((SELECT to_jsonb(st) - 'categorie' FROM st WHERE categorie = 'personnel'), '{}'::JSONB),
    'apprenants', COALESCE((SELECT to_jsonb(st) - 'categorie' FROM st WHERE categorie = 'apprenant'), '{}'::JSONB),
    'demandes', jsonb_build_object(
      'deposees', (SELECT count(*) FROM d WHERE (created_at AT TIME ZONE 'Africa/Lome')::DATE = v_jour),
      'acceptees', (SELECT count(*) FROM d WHERE statut = 'approuvee' AND (traite_le AT TIME ZONE 'Africa/Lome')::DATE = v_jour),
      'refusees', (SELECT count(*) FROM d WHERE statut = 'refusee' AND (traite_le AT TIME ZONE 'Africa/Lome')::DATE = v_jour),
      'en_attente', (SELECT count(*) FROM public.demandes WHERE statut = 'soumise')),
    'retards', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('nom', trim(COALESCE(x.prenom, '') || ' ' || COALESCE(x.nom, '')), 'categorie', x.categorie,
        'detail', COALESCE(x.filiere, x.service, x.role), 'minutes', x.retard_min,
        'arrivee', to_char(x.arrivee AT TIME ZONE 'Africa/Lome', 'HH24:MI')))
      FROM (SELECT * FROM s WHERE statut = 'retard' ORDER BY retard_min DESC LIMIT 50) x), '[]'::JSONB),
    'absents', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('nom', trim(COALESCE(x.prenom, '') || ' ' || COALESCE(x.nom, '')), 'categorie', x.categorie,
        'detail', COALESCE(x.filiere, x.service, x.role)))
      FROM (SELECT * FROM s WHERE statut = 'absent' ORDER BY categorie DESC, nom LIMIT 300) x), '[]'::JSONB),
    'decisions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('type', d.type, 'statut', d.statut, 'circuit', d.circuit,
        'demandeur', trim(COALESCE(pd.prenom, '') || ' ' || COALESCE(pd.nom, '')),
        'valideur', trim(COALESCE(pv.prenom, '') || ' ' || COALESCE(pv.nom, '')),
        'heure', to_char(d.traite_le AT TIME ZONE 'Africa/Lome', 'HH24:MI'), 'du', d.date_debut, 'au', d.date_fin, 'motif', left(d.motif, 160))
        ORDER BY d.traite_le)
      FROM d LEFT JOIN public.profils pd ON pd.id = d.demandeur_id LEFT JOIN public.profils pv ON pv.id = d.traite_par
      WHERE d.statut <> 'soumise' AND (d.traite_le AT TIME ZONE 'Africa/Lome')::DATE = v_jour), '[]'::JSONB)
  ) INTO v;
  PERFORM set_config('cefopexd.rapport', 'off', TRUE);
  RETURN v;
END $$;
GRANT EXECUTE ON FUNCTION public.calculer_rapport_pointage(DATE) TO authenticated;

-- Enregistre le rapport ; le soir (tâche automatique), le DG est notifié
CREATE OR REPLACE FUNCTION public.generer_rapport_pointage(p_jour DATE DEFAULT NULL, p_notifier BOOLEAN DEFAULT FALSE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_jour DATE := COALESCE(p_jour, (now() AT TIME ZONE 'Africa/Lome')::DATE);
  v JSONB;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.peut_voir_rapport_pointage() THEN
    RAISE EXCEPTION 'Rapport réservé à la direction.';
  END IF;
  v := public.calculer_rapport_pointage(v_jour);
  INSERT INTO public.rapports_pointage_jour (jour, donnees, genere_le) VALUES (v_jour, v, now())
  ON CONFLICT (jour) DO UPDATE SET donnees = EXCLUDED.donnees, genere_le = EXCLUDED.genere_le;
  IF p_notifier AND auth.uid() IS NULL THEN
    PERFORM public.notifier_roles(ARRAY['dg'],
      'Rapport de la journée du ' || to_char(v_jour, 'DD/MM/YYYY'),
      format('Personnel : %s présent(s), %s retard(s), %s absent(s), %s permission(s) · Apprenants : %s présent(s), %s retard(s), %s absent(s) · Demandes : %s acceptée(s), %s refusée(s), %s en attente',
        COALESCE(v #>> '{personnel,presents}', '0'), COALESCE(v #>> '{personnel,retards}', '0'),
        COALESCE(v #>> '{personnel,absents}', '0'), COALESCE(v #>> '{personnel,permissions}', '0'),
        COALESCE(v #>> '{apprenants,presents}', '0'), COALESCE(v #>> '{apprenants,retards}', '0'),
        COALESCE(v #>> '{apprenants,absents}', '0'),
        v #>> '{demandes,acceptees}', v #>> '{demandes,refusees}', v #>> '{demandes,en_attente}'),
      '/gestion/pointage/journal?jour=' || v_jour::TEXT);
  END IF;
  RETURN v;
END $$;
GRANT EXECUTE ON FUNCTION public.generer_rapport_pointage(DATE, BOOLEAN) TO authenticated;

-- Historique : un rapport pour chaque jour déjà pointé (400 jours au plus)
DO $$
DECLARE
  d DATE;
  v_debut DATE;
BEGIN
  SELECT min(jour) INTO v_debut FROM public.pointages;
  IF v_debut IS NULL THEN RETURN; END IF;
  v_debut := GREATEST(v_debut, (now() AT TIME ZONE 'Africa/Lome')::DATE - 400);
  FOR d IN SELECT g::DATE FROM generate_series(v_debut, (now() AT TIME ZONE 'Africa/Lome')::DATE - 1, INTERVAL '1 day') g LOOP
    PERFORM public.generer_rapport_pointage(d, FALSE);
  END LOOP;
END $$;

-- -------------------------------------------------------------
-- 5. TÂCHE AUTOMATIQUE : chaque soir à 21 h (Lomé = UTC toute l'année)
-- -------------------------------------------------------------
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'cefopexd-rapport-21h';
  PERFORM cron.schedule('cefopexd-rapport-21h', '0 21 * * *', 'SELECT public.generer_rapport_pointage(NULL, TRUE)');
EXCEPTION WHEN others THEN
  RAISE NOTICE 'Tâche automatique non programmée (pg_cron indisponible) : %', SQLERRM;
END $$;

-- -------------------------------------------------------------
-- 6. POINTAGE SANS INTERNET
--  Le téléphone scanne l'affiche du centre (QR fixe), garde le pointage avec l'heure,
--  la position GPS et un identifiant unique, puis l'envoie dès le retour de la connexion.
--  Le pointage est enregistré à l'heure du scan et marqué « hors ligne » pour la direction.
-- -------------------------------------------------------------
ALTER TABLE public.pointages ADD COLUMN IF NOT EXISTS hors_ligne BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.pointages ADD COLUMN IF NOT EXISTS synchronise_le TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.pointages_differes (
  id UUID PRIMARY KEY,                    -- créé par le téléphone : un renvoi ne fait pas de doublon
  profil_id UUID NOT NULL REFERENCES public.profils (id) ON DELETE CASCADE,
  moment TIMESTAMPTZ NOT NULL,            -- heure du scan (téléphone)
  recu_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  resultat JSONB
);
CREATE INDEX IF NOT EXISTS pointages_differes_profil_idx ON public.pointages_differes (profil_id, moment);
ALTER TABLE public.pointages_differes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Pointages différés : lecture" ON public.pointages_differes;
CREATE POLICY "Pointages différés : lecture" ON public.pointages_differes FOR SELECT TO authenticated
  USING (profil_id = auth.uid() OR public.peut_voir_pointage());

CREATE OR REPLACE FUNCTION public.enregistrer_pointage_differe(
  p_profil UUID, p_apprenant UUID, p_methode TEXT, p_moment TIMESTAMPTZ,
  p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_appareil TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.pointage_reglages;
  p public.pointages;
  v_local TIMESTAMP := p_moment AT TIME ZONE 'Africa/Lome';
  v_jour DATE := (p_moment AT TIME ZONE 'Africa/Lome')::DATE;
  v_heure TIME := (p_moment AT TIME ZONE 'Africa/Lome')::TIME;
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
    SELECT COALESCE(f.heure_debut, r.heure_debut_apprenants), COALESCE(f.heure_fin, r.heure_fin_apprenants), trim(a.prenom || ' ' || a.nom)
      INTO v_debut, v_fin, v_nom
      FROM public.apprenants a LEFT JOIN public.filieres f ON f.id = a.filiere_id WHERE a.id = p_apprenant;
  ELSE
    SELECT r.heure_debut_personnel, r.heure_fin_personnel, trim(COALESCE(pr.prenom, '') || ' ' || COALESCE(pr.nom, ''))
      INTO v_debut, v_fin, v_nom FROM public.profils pr WHERE pr.id = p_profil;
  END IF;

  SELECT * INTO p FROM public.pointages WHERE personne_id = COALESCE(p_apprenant, p_profil) AND jour = v_jour FOR UPDATE;

  -- ARRIVÉE (aussi quand le scan hors ligne est plus ancien que l'arrivée connue)
  IF p.id IS NULL OR p.arrivee IS NULL OR p_moment < p.arrivee - INTERVAL '3 minutes' THEN
    v_retard := GREATEST(0, floor(extract(epoch FROM (v_heure - v_debut)) / 60))::INT;
    IF NOT v_ouvre OR v_retard <= r.tolerance_min THEN v_retard := 0; END IF;
    INSERT INTO public.pointages (categorie, profil_id, apprenant_id, jour, arrivee, heure_prevue, retard_min, statut,
                                  methode_arrivee, latitude, longitude, appareil, saisi_par, hors_ligne, synchronise_le)
    VALUES (v_cat, p_profil, p_apprenant, v_jour, p_moment, v_debut, v_retard,
            CASE WHEN v_retard > 0 THEN 'retard' ELSE 'present' END,
            p_methode, p_lat, p_lng, left(p_appareil, 200), auth.uid(), TRUE, now())
    ON CONFLICT (personne_id, jour) DO UPDATE SET
      depart = CASE WHEN public.pointages.depart IS NULL THEN public.pointages.arrivee ELSE public.pointages.depart END,
      methode_depart = CASE WHEN public.pointages.depart IS NULL THEN public.pointages.methode_arrivee ELSE public.pointages.methode_depart END,
      arrivee = EXCLUDED.arrivee, heure_prevue = EXCLUDED.heure_prevue, retard_min = EXCLUDED.retard_min,
      statut = EXCLUDED.statut, methode_arrivee = EXCLUDED.methode_arrivee, latitude = EXCLUDED.latitude,
      longitude = EXCLUDED.longitude, appareil = EXCLUDED.appareil, saisi_par = EXCLUDED.saisi_par,
      hors_ligne = TRUE, synchronise_le = now();
    RETURN jsonb_build_object('action', 'arrivee', 'nom', v_nom, 'heure', to_char(v_heure, 'HH24:MI'), 'jour', v_jour,
      'retard_min', v_retard, 'heure_prevue', to_char(v_debut, 'HH24:MI'), 'categorie', v_cat, 'hors_ligne', TRUE);
  END IF;

  -- Scan rapproché, ou plus ancien que le départ déjà connu : rien à changer
  IF p_moment - COALESCE(p.depart, p.arrivee) < INTERVAL '3 minutes' THEN
    RETURN jsonb_build_object('action', 'deja', 'nom', v_nom, 'jour', v_jour,
      'heure', to_char(COALESCE(p.depart, p.arrivee) AT TIME ZONE 'Africa/Lome', 'HH24:MI'),
      'retard_min', p.retard_min, 'categorie', v_cat, 'type', CASE WHEN p.depart IS NULL THEN 'arrivee' ELSE 'depart' END, 'hors_ligne', TRUE);
  END IF;

  -- DÉPART
  UPDATE public.pointages SET depart = p_moment, methode_depart = p_methode,
    depart_anticipe = v_ouvre AND v_heure < v_fin, hors_ligne = TRUE, synchronise_le = now()
  WHERE id = p.id;
  RETURN jsonb_build_object('action', 'depart', 'nom', v_nom, 'heure', to_char(v_heure, 'HH24:MI'), 'jour', v_jour,
    'arrivee', to_char(p.arrivee AT TIME ZONE 'Africa/Lome', 'HH24:MI'),
    'anticipe', v_ouvre AND v_heure < v_fin, 'heure_fin', to_char(v_fin, 'HH24:MI'), 'categorie', v_cat,
    'duree_min', floor(extract(epoch FROM (p_moment - p.arrivee)) / 60)::INT, 'hors_ligne', TRUE);
END $$;
REVOKE EXECUTE ON FUNCTION public.enregistrer_pointage_differe(UUID, UUID, TEXT, TIMESTAMPTZ, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC, anon, authenticated;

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

  v_personnel := public.est_personnel() OR v_role IN ('dg', 'fondateur', 'comptable', 'surveillant', 'webmaster');
  IF v_aff = 'A' AND v_personnel THEN
    RAISE EXCEPTION 'Cette affiche est réservée aux apprenants : le personnel pointe sur l''affiche « Personnel ».';
  END IF;
  IF v_personnel THEN
    v_res := public.enregistrer_pointage_differe(auth.uid(), NULL, 'qr', p_moment, p_lat, p_lng, v_appareil);
  ELSE
    IF v_aff = 'P' THEN
      RAISE EXCEPTION 'Cette affiche est réservée au personnel : les apprenants pointent sur l''affiche « Apprenants ».';
    END IF;
    SELECT id INTO v_apprenant FROM public.apprenants WHERE profil_id = auth.uid() AND statut = 'actif' LIMIT 1;
    IF v_apprenant IS NULL THEN
      RAISE EXCEPTION 'Votre compte n''est rattaché ni au personnel ni à un dossier apprenant actif. Adressez-vous au secrétariat.';
    END IF;
    v_res := public.enregistrer_pointage_differe(auth.uid(), v_apprenant, 'qr', p_moment, p_lat, p_lng, v_appareil);
  END IF;
  INSERT INTO public.pointages_differes (id, profil_id, moment, resultat) VALUES (p_id, auth.uid(), p_moment, v_res);
  RETURN v_res;
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_differe(UUID, TEXT, TIMESTAMPTZ, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;
