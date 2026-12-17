-- =============================================
-- VALIDATION DES COMPTES : circuit rapide pour les membres
-- - Visiteurs, candidats, membres de la communauté et parents : validés par le secrétariat,
--   le webmaster, l'administration ou la Direction (pas d'attente).
-- - Apprenants, personnel, professeurs, administration et tout accès demandé : Directeur Général.
-- =============================================

CREATE OR REPLACE FUNCTION public.proteger_profil() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  adhesion BOOLEAN := COALESCE(current_setting('cefopexd.adhesion', TRUE), '') = 'on';
  validation BOOLEAN := COALESCE(current_setting('cefopexd.validation_membre', TRUE), '') = 'on';
BEGIN
  NEW.updated_at := now();
  NEW.id := OLD.id;
  IF auth.uid() IS NOT NULL THEN
    NEW.email := OLD.email;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.a_role(ARRAY['dg']) THEN
    IF adhesion AND OLD.role IN ('visiteur', 'membre') AND NEW.role = 'membre' THEN
      NEW.statut := 'valide';
    ELSIF validation THEN
      -- Validation rapide (fonction valider_compte_membre) : seul le statut change
      NEW.role := OLD.role;
      NEW.acces_demande := OLD.acces_demande;
    ELSE
      IF NOT (OLD.role = 'visiteur' AND NEW.role = 'candidat') THEN
        NEW.role := OLD.role;
      END IF;
      NEW.statut := OLD.statut;
      NEW.acces_demande := OLD.acces_demande;
    END IF;
    NEW.sections := OLD.sections;
    NEW.valide_par := OLD.valide_par;
    NEW.valide_le := OLD.valide_le;
  END IF;
  -- Seuls le Président Fondateur et l'accès principal nomment un Président Fondateur ;
  -- l'accès principal ne peut être donné ou retiré que par un accès principal
  IF auth.uid() IS NOT NULL AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF (NEW.role = 'principal' OR OLD.role = 'principal') AND public.mon_role() IS DISTINCT FROM 'principal' THEN
      NEW.role := OLD.role;
      NEW.statut := OLD.statut;
    ELSIF NEW.role = 'fondateur' AND public.mon_role() NOT IN ('fondateur', 'principal') THEN
      NEW.role := OLD.role;
    END IF;
  END IF;
  -- Le compte d'accès principal reste toujours validé
  IF OLD.role = 'principal' AND public.mon_role() IS DISTINCT FROM 'principal' AND auth.uid() IS NOT NULL THEN
    NEW.statut := OLD.statut;
  END IF;
  IF NEW.statut = 'valide' AND OLD.statut IS DISTINCT FROM 'valide' AND auth.uid() IS NOT NULL AND NOT adhesion THEN
    NEW.valide_par := auth.uid();
    NEW.valide_le := now();
  END IF;
  -- Poste attribué par la Direction : la demande d'accès est satisfaite
  IF NEW.role IS DISTINCT FROM OLD.role AND NEW.role NOT IN ('visiteur', 'candidat', 'membre') THEN
    NEW.acces_demande := NULL;
  END IF;
  RETURN NEW;
END $$;

-- Qui valide ce compte ? « rapide » (secrétariat, webmaster…) ou « dg »
CREATE OR REPLACE FUNCTION public.circuit_validation(p_role TEXT, p_acces TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_role IN ('visiteur', 'candidat', 'membre', 'parent') AND p_acces IS NULL THEN 'rapide' ELSE 'dg' END
$$;

-- Comptes en attente, visibles par les valideurs (y compris le webmaster, qui ne lit pas la table des profils)
CREATE OR REPLACE FUNCTION public.comptes_a_valider()
RETURNS TABLE (id UUID, prenom TEXT, nom TEXT, pseudo TEXT, email TEXT, telephone TEXT, role TEXT, statut TEXT,
               categorie_membre TEXT, fonction TEXT, organisation TEXT, acces_demande TEXT, created_at TIMESTAMPTZ, circuit TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.prenom, p.nom, p.pseudo, p.email, p.telephone, p.role, p.statut,
         p.categorie_membre, p.fonction, p.organisation, p.acces_demande, p.created_at,
         public.circuit_validation(p.role, p.acces_demande)
  FROM public.profils p
  WHERE public.a_role(ARRAY['dg', 'admin', 'secretaire', 'webmaster'])
    AND p.role <> 'principal'
    AND (p.statut = 'en_attente' OR p.acces_demande IS NOT NULL)
  ORDER BY (public.circuit_validation(p.role, p.acces_demande) = 'rapide') DESC, p.created_at
$$;
REVOKE ALL ON FUNCTION public.comptes_a_valider() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.comptes_a_valider() TO authenticated;

-- Validation rapide d'un compte membre (le DG garde la main sur les apprenants, le personnel et l'administration)
CREATE OR REPLACE FUNCTION public.valider_compte_membre(p_profil UUID, p_decision TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.profils;
BEGIN
  IF NOT public.a_role(ARRAY['dg', 'admin', 'secretaire', 'webmaster']) THEN
    RAISE EXCEPTION 'Validation réservée au secrétariat, au webmaster, à l''administration et à la Direction.';
  END IF;
  IF p_decision NOT IN ('valide', 'refuse') THEN RAISE EXCEPTION 'Décision invalide.'; END IF;
  SELECT * INTO c FROM public.profils WHERE id = p_profil;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte introuvable.'; END IF;
  IF public.circuit_validation(c.role, c.acces_demande) <> 'rapide' THEN
    RAISE EXCEPTION 'Ce compte (apprenant, personnel, administration ou accès demandé) est validé par le Directeur Général.';
  END IF;
  PERFORM set_config('cefopexd.validation_membre', 'on', TRUE);
  UPDATE public.profils SET statut = p_decision WHERE id = p_profil;
  PERFORM set_config('cefopexd.validation_membre', 'off', TRUE);
  PERFORM public.notifier_profil(p_profil,
    CASE WHEN p_decision = 'valide' THEN 'Votre compte CeFoPExD est validé' ELSE 'Votre demande de compte n''a pas été retenue' END,
    CASE WHEN p_decision = 'valide' THEN 'Bienvenue ! Votre espace est ouvert : CeFoPExD Chat, Live, Campus et TV.' ELSE 'Contactez le secrétariat du centre pour plus d''informations.' END,
    '/mon-espace');
END $$;
REVOKE ALL ON FUNCTION public.valider_compte_membre(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.valider_compte_membre(UUID, TEXT) TO authenticated;
