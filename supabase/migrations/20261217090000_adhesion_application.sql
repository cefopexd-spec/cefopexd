-- =============================================================
-- CeFoPExD — ADHÉSION DES MEMBRES ET MESSAGERIE OUVERTE À TOUS
--  * Deux parcours : les étudiants passent par la pré-inscription
--    (dossier validé par la Direction) ; le personnel, les professeurs,
--    les intervenants, partenaires et participants font une adhésion
--    simple et obtiennent tout de suite leur espace (rôle « membre »).
--  * Une demande d'accès « personnel » ou « professeur » est ensuite
--    confirmée par la Direction, qui attribue le poste.
--  * Messagerie : toute personne ayant un compte peut écrire au centre.
--  * Compteurs (messages non lus, notifications) pour l'application.
-- Script idempotent.
-- =============================================================

-- -------------------------------------------------------------
-- 1. RÔLE « MEMBRE » ET INFORMATIONS D'ADHÉSION
-- -------------------------------------------------------------
ALTER TABLE public.profils DROP CONSTRAINT IF EXISTS profils_role_check;
ALTER TABLE public.profils ADD CONSTRAINT profils_role_check CHECK (role IN (
  'visiteur', 'candidat', 'membre', 'apprenant', 'parent', 'professeur',
  'surveillant', 'comptable', 'secretaire', 'webmaster', 'admin', 'pedagogique', 'dg', 'fondateur', 'principal'));

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_cible_role_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_cible_role_check CHECK (cible_role IN (
  'apprenant', 'parent', 'membre', 'professeur', 'surveillant', 'comptable', 'secretaire', 'webmaster',
  'admin', 'pedagogique', 'dg', 'fondateur', 'principal', 'tous'));

ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS parcours TEXT;             -- 'etudiant' | 'membre'
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS categorie_membre TEXT;     -- personnel, professeur, intervenant…
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS organisation TEXT;         -- structure, entreprise, établissement
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS interets TEXT[];           -- cours, colloques, événements…
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS acces_demande TEXT;        -- accès demandé à confirmer par la Direction
ALTER TABLE public.profils ADD COLUMN IF NOT EXISTS adhesion_le TIMESTAMPTZ;

-- -------------------------------------------------------------
-- 2. PROTECTION DES PROFILS : l'adhésion (et seulement elle) fait passer
--    un visiteur au rôle « membre » validé
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_profil() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  adhesion BOOLEAN := COALESCE(current_setting('cefopexd.adhesion', TRUE), '') = 'on';
BEGIN
  NEW.updated_at := now();
  NEW.id := OLD.id;
  IF auth.uid() IS NOT NULL THEN
    NEW.email := OLD.email;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.a_role(ARRAY['dg']) THEN
    IF adhesion AND OLD.role IN ('visiteur', 'membre') AND NEW.role = 'membre' THEN
      NEW.statut := 'valide';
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

-- -------------------------------------------------------------
-- 3. ADHÉSION SIMPLE (personnel, professeurs, intervenants, partenaires…)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adherer(
  p_nom TEXT, p_prenom TEXT, p_categorie TEXT, p_fonction TEXT,
  p_organisation TEXT DEFAULT NULL, p_telephone TEXT DEFAULT NULL,
  p_interets TEXT[] DEFAULT NULL, p_motif TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  moi public.profils;
  demande TEXT;
  nom_complet TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour adhérer.'; END IF;
  SELECT * INTO moi FROM public.profils WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte introuvable.'; END IF;
  IF p_categorie NOT IN ('personnel', 'professeur', 'intervenant', 'partenaire', 'participant', 'ancien', 'parent', 'autre') THEN
    RAISE EXCEPTION 'Catégorie d''adhésion inconnue.';
  END IF;
  IF length(trim(COALESCE(p_nom, ''))) < 2 OR length(trim(COALESCE(p_prenom, ''))) < 2 THEN
    RAISE EXCEPTION 'Indiquez votre nom et votre prénom.';
  END IF;
  IF length(trim(COALESCE(p_fonction, ''))) < 2 THEN
    RAISE EXCEPTION 'Indiquez votre statut ou votre activité.';
  END IF;

  demande := CASE WHEN p_categorie IN ('personnel', 'professeur') THEN p_categorie ELSE NULL END;
  nom_complet := trim(p_prenom) || ' ' || upper(trim(p_nom));

  PERFORM set_config('cefopexd.adhesion', 'on', TRUE);
  UPDATE public.profils SET
    nom = left(trim(p_nom), 120),
    prenom = left(trim(p_prenom), 120),
    telephone = COALESCE(NULLIF(left(trim(COALESCE(p_telephone, '')), 40), ''), telephone),
    fonction = left(trim(p_fonction), 120),
    organisation = NULLIF(left(trim(COALESCE(p_organisation, '')), 160), ''),
    categorie_membre = p_categorie,
    interets = p_interets,
    motif = COALESCE(NULLIF(left(trim(COALESCE(p_motif, '')), 1000), ''), motif, 'Adhésion à la plateforme'),
    type_demandeur = CASE p_categorie WHEN 'parent' THEN 'parent' WHEN 'personnel' THEN 'administration'
                                      WHEN 'professeur' THEN 'administration' ELSE 'autre' END,
    parcours = 'membre',
    acces_demande = demande,
    adhesion_le = COALESCE(adhesion_le, now()),
    profil_complet = TRUE,
    -- Les comptes déjà dotés d'un poste ou d'un dossier étudiant le gardent
    role = CASE WHEN role IN ('visiteur', 'membre') THEN 'membre' ELSE role END
  WHERE id = auth.uid();
  PERFORM set_config('cefopexd.adhesion', 'off', TRUE);

  IF moi.adhesion_le IS NULL THEN
    PERFORM public.notifier_roles(ARRAY['dg', 'admin', 'secretaire'],
      CASE WHEN demande IS NOT NULL THEN 'Demande d''accès ' || demande ELSE 'Nouveau membre' END,
      nom_complet || ' — ' || trim(p_fonction) || COALESCE(' (' || NULLIF(trim(COALESCE(p_organisation, '')), '') || ')', ''),
      '/gestion/comptes?filtre=' || CASE WHEN demande IS NOT NULL THEN 'demandes' ELSE 'communaute' END);
  END IF;
  RETURN jsonb_build_object('role', (SELECT role FROM public.profils WHERE id = auth.uid()), 'demande', demande);
END $$;
REVOKE EXECUTE ON FUNCTION public.adherer(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adherer(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], TEXT) TO authenticated;

-- -------------------------------------------------------------
-- 4. MESSAGERIE OUVERTE À TOUTE PERSONNE AYANT UN COMPTE
-- -------------------------------------------------------------
-- Peut discuter : compte complété et non refusé (validé ou en attente)
CREATE OR REPLACE FUNCTION public.peut_discuter() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profils WHERE id = auth.uid() AND statut <> 'refuse' AND profil_complet)
$$;

-- Personnes que le centre met en relation avec le public (accueil, direction, enseignants)
CREATE OR REPLACE FUNCTION public.est_role_accueil(p_role TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_role IN ('dg', 'fondateur', 'admin', 'secretaire', 'pedagogique', 'professeur', 'comptable', 'surveillant', 'webmaster')
$$;

-- Création : discussions directes pour tous ; groupes pour les comptes validés
DROP POLICY IF EXISTS "Conversations : création" ON public.conversations;
CREATE POLICY "Conversations : création" ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (cree_par = auth.uid() AND public.peut_discuter()
              AND (type = 'direct' OR public.mon_role() IS NOT NULL)
              AND (categorie IN ('libre', 'accueil') OR public.a_role(ARRAY['dg', 'admin', 'secretaire', 'pedagogique'])));

ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_categorie_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_categorie_check
  CHECK (categorie IN ('libre', 'accueil', 'filiere', 'personnel', 'administration', 'fondateurs', 'professeurs', 'apprenants', 'tous'));

-- Annuaire : le personnel et les apprenants voient tous les membres validés ;
-- le public (visiteurs, candidats, membres, parents) voit l'équipe du centre et ses contacts
DROP FUNCTION IF EXISTS public.annuaire();
CREATE OR REPLACE FUNCTION public.annuaire()
RETURNS TABLE (id UUID, pseudo TEXT, prenom TEXT, nom TEXT, role TEXT, photo_path TEXT, photo_url TEXT, filiere TEXT, service TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.pseudo, p.prenom, p.nom, p.role, p.photo_path, p.photo_url,
         (SELECT f.nom FROM public.apprenants a JOIN public.filieres f ON f.id = a.filiere_id WHERE a.profil_id = p.id LIMIT 1),
         COALESCE(p.service, CASE WHEN p.role = 'membre' THEN p.fonction END)
  FROM public.profils p
  WHERE public.peut_discuter() AND p.role <> 'principal' AND (
    p.id = auth.uid()
    OR (p.statut = 'valide' AND (public.est_personnel() OR public.mon_role() = 'apprenant'))
    OR (p.statut = 'valide' AND public.est_role_accueil(p.role))
    OR EXISTS (SELECT 1 FROM public.conversation_membres a JOIN public.conversation_membres b
               ON a.conversation_id = b.conversation_id WHERE a.profil_id = auth.uid() AND b.profil_id = p.id)
  )
  ORDER BY p.nom, p.prenom
$$;
GRANT EXECUTE ON FUNCTION public.annuaire() TO authenticated;

-- « Écrire au CeFoPExD » : une discussion avec l'accueil (secrétariat et administration)
CREATE OR REPLACE FUNCTION public.contacter_centre(p_message TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conv UUID;
  v_nom TEXT;
BEGIN
  IF NOT public.peut_discuter() THEN RAISE EXCEPTION 'Complétez d''abord votre profil.'; END IF;
  SELECT id INTO v_conv FROM public.conversations WHERE cree_par = auth.uid() AND categorie = 'accueil' LIMIT 1;
  SELECT trim(COALESCE(prenom, '') || ' ' || COALESCE(nom, '')) INTO v_nom FROM public.profils WHERE id = auth.uid();
  IF v_conv IS NULL THEN
    INSERT INTO public.conversations (cree_par, type, titre, description, categorie)
    VALUES (auth.uid(), 'groupe', 'Accueil CeFoPExD · ' || COALESCE(NULLIF(v_nom, ''), 'Visiteur'),
            'Discussion avec le secrétariat et l''administration du centre.', 'accueil')
    RETURNING id INTO v_conv;
    INSERT INTO public.conversation_membres (conversation_id, profil_id, role)
    VALUES (v_conv, auth.uid(), 'membre') ON CONFLICT DO NOTHING;
    INSERT INTO public.conversation_membres (conversation_id, profil_id, role, dernier_lu_at)
    SELECT v_conv, p.id, 'admin', now() - interval '1 minute' FROM public.profils p
    WHERE p.statut = 'valide' AND p.role IN ('secretaire', 'admin')
    ON CONFLICT DO NOTHING;
    -- Sans secrétariat ni administration : la Direction répond
    IF NOT EXISTS (SELECT 1 FROM public.conversation_membres WHERE conversation_id = v_conv AND profil_id <> auth.uid()) THEN
      INSERT INTO public.conversation_membres (conversation_id, profil_id, role, dernier_lu_at)
      SELECT v_conv, p.id, 'admin', now() - interval '1 minute' FROM public.profils p WHERE p.statut = 'valide' AND p.role IN ('dg', 'fondateur')
      ON CONFLICT DO NOTHING;
    END IF;
    INSERT INTO public.chat_messages (conversation_id, auteur_id, type, contenu)
    VALUES (v_conv, auth.uid(), 'systeme', COALESCE(NULLIF(v_nom, ''), 'Un visiteur') || ' a ouvert une discussion avec l''accueil du centre.');
  END IF;
  IF length(trim(COALESCE(p_message, ''))) > 0 THEN
    INSERT INTO public.chat_messages (conversation_id, auteur_id, type, contenu)
    VALUES (v_conv, auth.uid(), 'texte', left(trim(p_message), 4000));
  END IF;
  RETURN v_conv;
END $$;
REVOKE EXECUTE ON FUNCTION public.contacter_centre(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contacter_centre(TEXT) TO authenticated;

-- -------------------------------------------------------------
-- 5. COMPTEURS DE L'APPLICATION (badges du menu)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mes_compteurs() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'messages', (
      SELECT COUNT(*) FROM public.chat_messages m
      JOIN public.conversation_membres cm ON cm.conversation_id = m.conversation_id AND cm.profil_id = auth.uid()
      WHERE m.auteur_id <> auth.uid() AND m.type <> 'systeme'
        AND m.created_at > COALESCE(cm.dernier_lu_at, '-infinity'::TIMESTAMPTZ)
    ),
    'notifications', (SELECT COUNT(*) FROM public.notifications WHERE destinataire_id = auth.uid() AND NOT COALESCE(lu, FALSE))
  )
$$;
GRANT EXECUTE ON FUNCTION public.mes_compteurs() TO authenticated;
