-- =============================================
-- CEFOPEXD TV : seule l'administration (Direction et administrateur) crée et publie
-- =============================================
CREATE OR REPLACE FUNCTION public.peut_gerer_tv() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'fondateur', 'principal', 'admin'])
$$;

-- Les œuvres proposées sont notifiées à l'administration uniquement
CREATE OR REPLACE FUNCTION public.tv_notifier() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.statut = 'en_attente' THEN
    INSERT INTO public.notifications (destinataire_id, titre, message, lien)
    SELECT p.id, 'CeFoPExD TV : œuvre à valider', coalesce(NEW.auteur_nom, 'Un apprenant') || ' propose « ' || NEW.titre || ' ».', '/gestion/tv?statut=en_attente'
    FROM public.profils p WHERE p.statut = 'valide' AND p.role IN ('dg', 'fondateur', 'admin');
  ELSIF TG_OP = 'UPDATE' AND NEW.statut = 'publie' AND OLD.statut = 'en_attente' AND NEW.auteur_id IS NOT NULL THEN
    PERFORM public.notifier_profil(NEW.auteur_id, 'Votre œuvre est publiée sur CeFoPExD TV', NEW.titre, '/tv?v=' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
