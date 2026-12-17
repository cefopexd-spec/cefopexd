-- =============================================================
-- BORNE DE POINTAGE SANS INTERNET
-- Quand la connexion est coupée, la borne lit les badges et garde chaque passage
-- (heure exacte, identifiant unique), puis les envoie au retour d'Internet.
-- =============================================================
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
    SELECT profil_id INTO v_profil FROM public.apprenants WHERE id = v_id AND statut = 'actif';
    IF NOT FOUND THEN RAISE EXCEPTION 'Apprenant introuvable ou inactif.'; END IF;
    v_apprenant := v_id;
  ELSIF EXISTS (SELECT 1 FROM public.profils WHERE id = v_id AND statut = 'valide'
                AND role IN ('dg', 'fondateur', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster')) THEN
    v_profil := v_id;
  ELSE
    v_profil := v_id;
    SELECT id INTO v_apprenant FROM public.apprenants WHERE profil_id = v_id AND statut = 'actif' LIMIT 1;
    IF v_apprenant IS NULL THEN RAISE EXCEPTION 'Ce badge ne correspond à aucun membre actif.'; END IF;
  END IF;

  v_res := public.enregistrer_pointage_differe(v_profil, v_apprenant, 'badge', p_moment, NULL, NULL, 'Borne hors ligne');
  INSERT INTO public.pointages_differes (id, profil_id, moment, resultat) VALUES (p_id, auth.uid(), p_moment, v_res);
  RETURN v_res;
END $$;
GRANT EXECUTE ON FUNCTION public.pointer_badge_differe(UUID, TEXT, TIMESTAMPTZ) TO authenticated;
