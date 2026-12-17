-- =============================================
-- CEFOPEXD TV : le webmaster et le secrétariat voient la chaîne et produisent ;
-- leurs vidéos sont soumises à la validation de la Direction (seuls DG et administrateur publient)
-- =============================================
CREATE OR REPLACE FUNCTION public.peut_contribuer_tv() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.peut_gerer_tv() OR public.a_role(ARRAY['webmaster', 'secretaire'])
$$;
GRANT EXECUTE ON FUNCTION public.peut_contribuer_tv() TO authenticated, anon;

-- Lecture : toute la chaîne (y compris brouillons et contenus à valider)
DROP POLICY IF EXISTS "TV : lecture" ON public.tv_contenus;
CREATE POLICY "TV : lecture" ON public.tv_contenus FOR SELECT TO anon, authenticated
  USING (statut = 'publie' OR public.peut_contribuer_tv() OR auteur_id = auth.uid());

-- Production : brouillon ou envoi à la validation, jamais de publication directe
DROP POLICY IF EXISTS "TV : produire (contributeurs)" ON public.tv_contenus;
CREATE POLICY "TV : produire (contributeurs)" ON public.tv_contenus FOR INSERT TO authenticated
  WITH CHECK (public.peut_contribuer_tv() AND auteur_id = auth.uid() AND statut IN ('brouillon', 'en_attente'));
DROP POLICY IF EXISTS "TV : modifier ses productions" ON public.tv_contenus;
CREATE POLICY "TV : modifier ses productions" ON public.tv_contenus FOR UPDATE TO authenticated
  USING (public.peut_contribuer_tv() AND auteur_id = auth.uid() AND statut IN ('brouillon', 'en_attente', 'masque'))
  WITH CHECK (public.peut_contribuer_tv() AND auteur_id = auth.uid() AND statut IN ('brouillon', 'en_attente'));
DROP POLICY IF EXISTS "TV : retirer ses productions" ON public.tv_contenus;
CREATE POLICY "TV : retirer ses productions" ON public.tv_contenus FOR DELETE TO authenticated
  USING (public.peut_contribuer_tv() AND auteur_id = auth.uid() AND statut <> 'publie');

-- Bandeau : visible par les contributeurs dans la gestion
DROP POLICY IF EXISTS "Bandeau TV : lecture" ON public.tv_bandeau;
CREATE POLICY "Bandeau TV : lecture" ON public.tv_bandeau FOR SELECT TO anon, authenticated
  USING ((actif AND (fin IS NULL OR fin > now())) OR public.peut_contribuer_tv());

-- Une production envoyée à la validation prévient la Direction ; publiée, son auteur est prévenu
CREATE OR REPLACE FUNCTION public.tv_notifier() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut = 'en_attente' AND (TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM 'en_attente') THEN
    INSERT INTO public.notifications (destinataire_id, titre, message, lien)
    SELECT p.id, 'CeFoPExD TV : vidéo à valider',
      coalesce(NEW.auteur_nom, 'Un membre') || ' soumet « ' || NEW.titre || ' » à votre validation.', '/gestion/tv?statut=en_attente'
    FROM public.profils p WHERE p.statut = 'valide' AND p.role IN ('dg', 'fondateur', 'admin') AND p.id IS DISTINCT FROM NEW.auteur_id;
  ELSIF TG_OP = 'UPDATE' AND NEW.statut = 'publie' AND OLD.statut = 'en_attente' AND NEW.auteur_id IS NOT NULL THEN
    PERFORM public.notifier_profil(NEW.auteur_id, 'Votre vidéo est publiée sur CeFoPExD TV', NEW.titre, '/tv?v=' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
