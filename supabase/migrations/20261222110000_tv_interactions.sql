-- =============================================================
-- CEFOPEXD TV : « J'aime », commentaires et abonnement à la chaîne
-- (les abonnés sont prévenus de chaque nouvelle vidéo publiée)
-- =============================================================
ALTER TABLE public.tv_contenus ADD COLUMN IF NOT EXISTS jaime INT NOT NULL DEFAULT 0;
ALTER TABLE public.tv_contenus ADD COLUMN IF NOT EXISTS nb_commentaires INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.tv_jaime (
  contenu_id UUID NOT NULL REFERENCES public.tv_contenus (id) ON DELETE CASCADE,
  profil_id UUID NOT NULL REFERENCES public.profils (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (contenu_id, profil_id)
);
ALTER TABLE public.tv_jaime ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "TV j'aime : les siens" ON public.tv_jaime;
CREATE POLICY "TV j'aime : les siens" ON public.tv_jaime FOR SELECT TO authenticated USING (profil_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.tv_commentaires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contenu_id UUID NOT NULL REFERENCES public.tv_contenus (id) ON DELETE CASCADE,
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  auteur_nom TEXT,
  texte TEXT NOT NULL CHECK (length(trim(texte)) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tv_commentaires_contenu_idx ON public.tv_commentaires (contenu_id, created_at DESC);
ALTER TABLE public.tv_commentaires ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "TV commentaires : lecture" ON public.tv_commentaires;
CREATE POLICY "TV commentaires : lecture" ON public.tv_commentaires FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.tv_contenus c WHERE c.id = contenu_id AND (c.statut = 'publie' OR public.peut_gerer_tv())));
DROP POLICY IF EXISTS "TV commentaires : écrire" ON public.tv_commentaires;
CREATE POLICY "TV commentaires : écrire" ON public.tv_commentaires FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND public.mon_role() IS NOT NULL
              AND EXISTS (SELECT 1 FROM public.tv_contenus c WHERE c.id = contenu_id AND c.statut = 'publie'));
DROP POLICY IF EXISTS "TV commentaires : retirer" ON public.tv_commentaires;
CREATE POLICY "TV commentaires : retirer" ON public.tv_commentaires FOR DELETE TO authenticated
  USING (auteur_id = auth.uid() OR public.peut_gerer_tv());

CREATE TABLE IF NOT EXISTS public.tv_abonnes (
  profil_id UUID PRIMARY KEY REFERENCES public.profils (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tv_abonnes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "TV abonnés : soi" ON public.tv_abonnes;
CREATE POLICY "TV abonnés : soi" ON public.tv_abonnes FOR ALL TO authenticated
  USING (profil_id = auth.uid()) WITH CHECK (profil_id = auth.uid());

-- Nom affiché et compteur des commentaires ; l'auteur de la vidéo est prévenu
CREATE OR REPLACE FUNCTION public.tv_commentaire_suivi() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_auteur UUID;
  v_titre TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.tv_contenus SET nb_commentaires = nb_commentaires + 1 WHERE id = NEW.contenu_id RETURNING auteur_id, titre INTO v_auteur, v_titre;
    IF v_auteur IS NOT NULL AND v_auteur <> NEW.auteur_id THEN
      PERFORM public.notifier_profil(v_auteur, 'Nouveau commentaire sur CeFoPExD TV',
        coalesce(NEW.auteur_nom, 'Un membre') || ' sur « ' || v_titre || ' » : ' || left(NEW.texte, 100), '/tv?v=' || NEW.contenu_id);
    END IF;
    RETURN NEW;
  END IF;
  UPDATE public.tv_contenus SET nb_commentaires = GREATEST(0, nb_commentaires - 1) WHERE id = OLD.contenu_id;
  RETURN OLD;
END $$;
CREATE OR REPLACE FUNCTION public.tv_commentaire_nom() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT COALESCE(NULLIF(trim(concat_ws(' ', prenom, nom)), ''), pseudo) INTO NEW.auteur_nom FROM public.profils WHERE id = NEW.auteur_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tv_commentaires_nom ON public.tv_commentaires;
CREATE TRIGGER tv_commentaires_nom BEFORE INSERT ON public.tv_commentaires FOR EACH ROW EXECUTE FUNCTION public.tv_commentaire_nom();
DROP TRIGGER IF EXISTS tv_commentaires_suivi ON public.tv_commentaires;
CREATE TRIGGER tv_commentaires_suivi AFTER INSERT OR DELETE ON public.tv_commentaires FOR EACH ROW EXECUTE FUNCTION public.tv_commentaire_suivi();

-- « J'aime » : bascule et renvoie le nouvel état
CREATE OR REPLACE FUNCTION public.tv_jaimer(p_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_total INT;
  v_aime BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour aimer cette vidéo.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tv_contenus WHERE id = p_id AND statut = 'publie') THEN RAISE EXCEPTION 'Vidéo introuvable.'; END IF;
  DELETE FROM public.tv_jaime WHERE contenu_id = p_id AND profil_id = auth.uid();
  IF FOUND THEN
    v_aime := FALSE;
    UPDATE public.tv_contenus SET jaime = GREATEST(0, jaime - 1) WHERE id = p_id RETURNING jaime INTO v_total;
  ELSE
    INSERT INTO public.tv_jaime (contenu_id, profil_id) VALUES (p_id, auth.uid());
    v_aime := TRUE;
    UPDATE public.tv_contenus SET jaime = jaime + 1 WHERE id = p_id RETURNING jaime INTO v_total;
  END IF;
  RETURN jsonb_build_object('aime', v_aime, 'total', v_total);
END $$;
REVOKE ALL ON FUNCTION public.tv_jaimer(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tv_jaimer(UUID) TO authenticated;

-- Statistiques d'une vidéo pour le lecteur (fonctionne aussi sans compte)
CREATE OR REPLACE FUNCTION public.tv_stats(p_id UUID) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'jaime', c.jaime, 'commentaires', c.nb_commentaires, 'vues', c.vues,
    'aime', auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.tv_jaime j WHERE j.contenu_id = c.id AND j.profil_id = auth.uid()),
    'abonne', auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.tv_abonnes a WHERE a.profil_id = auth.uid()),
    'abonnes', (SELECT count(*) FROM public.tv_abonnes))
  FROM public.tv_contenus c WHERE c.id = p_id AND c.statut = 'publie'
$$;
GRANT EXECUTE ON FUNCTION public.tv_stats(UUID) TO anon, authenticated;

-- Nouvelle vidéo publiée : tous les abonnés sont prévenus
CREATE OR REPLACE FUNCTION public.tv_prevenir_abonnes() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut = 'publie' AND (TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM 'publie') THEN
    INSERT INTO public.notifications (destinataire_id, titre, message, lien)
    SELECT a.profil_id, 'Nouveau sur CeFoPExD TV', NEW.titre, '/tv?v=' || NEW.id
    FROM public.tv_abonnes a WHERE a.profil_id IS DISTINCT FROM NEW.auteur_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tv_contenus_abonnes ON public.tv_contenus;
CREATE TRIGGER tv_contenus_abonnes AFTER INSERT OR UPDATE OF statut ON public.tv_contenus
  FOR EACH ROW EXECUTE FUNCTION public.tv_prevenir_abonnes();
