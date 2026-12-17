-- =============================================================
-- CEFOPEXD CAMPUS : PLATEFORME DES COURS EN LIGNE
-- Cours par filière, contenus (vidéos, documents, liens, textes),
-- devoirs / exposés et rendus notés, quiz corrigés automatiquement,
-- questions des étudiants, cours en direct rattachés à un cours.
-- =============================================================

-- -------------------------------------------------------------
-- 1. TABLES
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titre TEXT NOT NULL CHECK (length(titre) BETWEEN 2 AND 160),
  description TEXT,
  objectifs TEXT,
  filiere_id UUID REFERENCES public.filieres (id) ON DELETE SET NULL,   -- vide : ouvert à tous les apprenants
  matiere_id UUID REFERENCES public.matieres (id) ON DELETE SET NULL,
  niveau TEXT,
  couleur TEXT NOT NULL DEFAULT '#0B22D6',
  professeur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  publie BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_filiere_idx ON public.cours (filiere_id);
CREATE INDEX IF NOT EXISTS cours_professeur_idx ON public.cours (professeur_id);

CREATE TABLE IF NOT EXISTS public.cours_ressources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cours_id UUID NOT NULL REFERENCES public.cours (id) ON DELETE CASCADE,
  chapitre TEXT,
  titre TEXT NOT NULL CHECK (length(titre) BETWEEN 1 AND 200),
  description TEXT,
  type TEXT NOT NULL CHECK (type IN ('video', 'document', 'lien', 'texte')),
  cle TEXT, stockage TEXT CHECK (stockage IN ('r2', 'supabase')), nom_fichier TEXT, mime TEXT, taille BIGINT,
  url TEXT,
  contenu TEXT,
  ordre INT NOT NULL DEFAULT 0,
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_ressources_cours_idx ON public.cours_ressources (cours_id, ordre);

CREATE TABLE IF NOT EXISTS public.cours_devoirs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cours_id UUID NOT NULL REFERENCES public.cours (id) ON DELETE CASCADE,
  titre TEXT NOT NULL CHECK (length(titre) BETWEEN 2 AND 200),
  consignes TEXT,
  genre TEXT NOT NULL DEFAULT 'devoir' CHECK (genre IN ('devoir', 'expose', 'exercice', 'projet')),
  date_limite TIMESTAMPTZ,
  bareme NUMERIC(5, 2) NOT NULL DEFAULT 20 CHECK (bareme > 0),
  cle TEXT, stockage TEXT CHECK (stockage IN ('r2', 'supabase')), nom_fichier TEXT,   -- sujet joint
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_devoirs_cours_idx ON public.cours_devoirs (cours_id);

CREATE TABLE IF NOT EXISTS public.cours_rendus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  devoir_id UUID NOT NULL REFERENCES public.cours_devoirs (id) ON DELETE CASCADE,
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  auteur_nom TEXT,
  commentaire TEXT,
  cle TEXT, stockage TEXT CHECK (stockage IN ('r2', 'supabase')), nom_fichier TEXT, mime TEXT, taille BIGINT,
  note NUMERIC(5, 2),
  appreciation TEXT,
  corrige_le TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (devoir_id, auteur_id)
);

CREATE TABLE IF NOT EXISTS public.cours_quiz (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cours_id UUID NOT NULL REFERENCES public.cours (id) ON DELETE CASCADE,
  titre TEXT NOT NULL CHECK (length(titre) BETWEEN 2 AND 200),
  consignes TEXT,
  questions JSONB NOT NULL DEFAULT '[]',          -- [{ texte, choix: [..], points, multiple }] (sans les réponses)
  duree_min INT CHECK (duree_min IS NULL OR duree_min BETWEEN 1 AND 300),
  tentatives_max INT NOT NULL DEFAULT 1 CHECK (tentatives_max BETWEEN 1 AND 20),
  publie BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_quiz_cours_idx ON public.cours_quiz (cours_id);

-- Bonnes réponses : visibles du seul enseignant
CREATE TABLE IF NOT EXISTS public.cours_quiz_corriges (
  quiz_id UUID PRIMARY KEY REFERENCES public.cours_quiz (id) ON DELETE CASCADE,
  reponses JSONB NOT NULL DEFAULT '[]'              -- [[indices des bonnes réponses], …]
);

CREATE TABLE IF NOT EXISTS public.cours_quiz_tentatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.cours_quiz (id) ON DELETE CASCADE,
  auteur_id UUID NOT NULL REFERENCES public.profils (id) ON DELETE CASCADE,
  auteur_nom TEXT,
  reponses JSONB NOT NULL DEFAULT '[]',
  score NUMERIC(6, 2) NOT NULL DEFAULT 0,
  total NUMERIC(6, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_quiz_tentatives_idx ON public.cours_quiz_tentatives (quiz_id, auteur_id);

CREATE TABLE IF NOT EXISTS public.cours_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cours_id UUID NOT NULL REFERENCES public.cours (id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.cours_questions (id) ON DELETE CASCADE,
  auteur_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profils (id) ON DELETE CASCADE,
  auteur_nom TEXT,
  contenu TEXT NOT NULL CHECK (length(contenu) BETWEEN 1 AND 4000),
  cle TEXT, stockage TEXT CHECK (stockage IN ('r2', 'supabase')), nom_fichier TEXT,
  resolue BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cours_questions_cours_idx ON public.cours_questions (cours_id, created_at);

-- Un cours en direct peut appartenir à un cours du Campus
ALTER TABLE public.sessions_live ADD COLUMN IF NOT EXISTS cours_id UUID REFERENCES public.cours (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS sessions_live_cours_idx ON public.sessions_live (cours_id);

-- -------------------------------------------------------------
-- 2. DROIT SUR UN COURS : 'enseignant', 'etudiant', 'lecteur' ou NULL
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acces_cours(p_cours UUID) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN public.mon_role() IS NULL THEN NULL
    WHEN c.professeur_id = auth.uid() OR public.peut_gerer_classes() THEN 'enseignant'
    WHEN NOT c.publie THEN NULL
    WHEN public.est_personnel() THEN 'lecteur'
    WHEN c.filiere_id IS NULL THEN 'etudiant'
    WHEN EXISTS (SELECT 1 FROM public.apprenants a WHERE a.profil_id = auth.uid() AND a.filiere_id = c.filiere_id AND a.statut = 'actif') THEN 'etudiant'
    WHEN EXISTS (
      SELECT 1 FROM public.cles_utilisations u JOIN public.cles_acces k ON k.id = u.cle_id
      WHERE u.profil_id = auth.uid() AND k.actif AND (k.expire_le IS NULL OR k.expire_le > now())
        AND (k.portee = 'toutes' OR (k.portee = 'filiere' AND k.filiere_id = c.filiere_id))
    ) THEN 'etudiant'
    ELSE NULL
  END
  FROM public.cours c WHERE c.id = p_cours
$$;
GRANT EXECUTE ON FUNCTION public.acces_cours(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.peut_creer_cours() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['professeur', 'dg', 'admin', 'pedagogique'])
$$;
GRANT EXECUTE ON FUNCTION public.peut_creer_cours() TO authenticated;

-- -------------------------------------------------------------
-- 3. SÉCURITÉ (RLS)
-- -------------------------------------------------------------
ALTER TABLE public.cours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_ressources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_devoirs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_rendus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_quiz ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_quiz_corriges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_quiz_tentatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cours_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cours : lecture" ON public.cours;
CREATE POLICY "Cours : lecture" ON public.cours FOR SELECT TO authenticated
  USING (professeur_id = auth.uid() OR public.peut_gerer_classes() OR public.acces_cours(id) IS NOT NULL);
DROP POLICY IF EXISTS "Cours : création" ON public.cours;
CREATE POLICY "Cours : création" ON public.cours FOR INSERT TO authenticated
  WITH CHECK (public.peut_creer_cours() AND (professeur_id = auth.uid() OR public.peut_gerer_classes()));
DROP POLICY IF EXISTS "Cours : modification" ON public.cours;
CREATE POLICY "Cours : modification" ON public.cours FOR UPDATE TO authenticated
  USING (professeur_id = auth.uid() OR public.peut_gerer_classes())
  WITH CHECK (professeur_id = auth.uid() OR public.peut_gerer_classes());
DROP POLICY IF EXISTS "Cours : suppression" ON public.cours;
CREATE POLICY "Cours : suppression" ON public.cours FOR DELETE TO authenticated USING (professeur_id = auth.uid() OR public.peut_gerer_classes());

DROP POLICY IF EXISTS "Ressources : lecture" ON public.cours_ressources;
CREATE POLICY "Ressources : lecture" ON public.cours_ressources FOR SELECT TO authenticated USING (public.acces_cours(cours_id) IS NOT NULL);
DROP POLICY IF EXISTS "Ressources : gestion" ON public.cours_ressources;
CREATE POLICY "Ressources : gestion" ON public.cours_ressources FOR ALL TO authenticated
  USING (public.acces_cours(cours_id) = 'enseignant') WITH CHECK (public.acces_cours(cours_id) = 'enseignant');

DROP POLICY IF EXISTS "Devoirs : lecture" ON public.cours_devoirs;
CREATE POLICY "Devoirs : lecture" ON public.cours_devoirs FOR SELECT TO authenticated USING (public.acces_cours(cours_id) IS NOT NULL);
DROP POLICY IF EXISTS "Devoirs : gestion" ON public.cours_devoirs;
CREATE POLICY "Devoirs : gestion" ON public.cours_devoirs FOR ALL TO authenticated
  USING (public.acces_cours(cours_id) = 'enseignant') WITH CHECK (public.acces_cours(cours_id) = 'enseignant');

CREATE OR REPLACE FUNCTION public.enseigne_devoir(p_devoir UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT public.acces_cours(d.cours_id) = 'enseignant' FROM public.cours_devoirs d WHERE d.id = p_devoir), FALSE)
$$;
CREATE OR REPLACE FUNCTION public.suit_devoir(p_devoir UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT public.acces_cours(d.cours_id) IN ('etudiant', 'lecteur', 'enseignant') FROM public.cours_devoirs d WHERE d.id = p_devoir), FALSE)
$$;
GRANT EXECUTE ON FUNCTION public.enseigne_devoir(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.suit_devoir(UUID) TO authenticated;

DROP POLICY IF EXISTS "Rendus : lecture" ON public.cours_rendus;
CREATE POLICY "Rendus : lecture" ON public.cours_rendus FOR SELECT TO authenticated
  USING (auteur_id = auth.uid() OR public.enseigne_devoir(devoir_id));
DROP POLICY IF EXISTS "Rendus : dépôt" ON public.cours_rendus;
CREATE POLICY "Rendus : dépôt" ON public.cours_rendus FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND public.suit_devoir(devoir_id));
DROP POLICY IF EXISTS "Rendus : modification" ON public.cours_rendus;
CREATE POLICY "Rendus : modification" ON public.cours_rendus FOR UPDATE TO authenticated
  USING (auteur_id = auth.uid() OR public.enseigne_devoir(devoir_id))
  WITH CHECK (auteur_id = auth.uid() OR public.enseigne_devoir(devoir_id));
DROP POLICY IF EXISTS "Rendus : retrait" ON public.cours_rendus;
CREATE POLICY "Rendus : retrait" ON public.cours_rendus FOR DELETE TO authenticated
  USING ((auteur_id = auth.uid() AND corrige_le IS NULL) OR public.enseigne_devoir(devoir_id));

-- L'étudiant ne peut pas se noter lui-même ; la note horodate la correction
CREATE OR REPLACE FUNCTION public.proteger_rendu() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.enseigne_devoir(NEW.devoir_id) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.note := NULL; NEW.appreciation := NULL; NEW.corrige_le := NULL;
    ELSE
      NEW.note := OLD.note; NEW.appreciation := OLD.appreciation; NEW.corrige_le := OLD.corrige_le;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND (NEW.note IS DISTINCT FROM OLD.note OR NEW.appreciation IS DISTINCT FROM OLD.appreciation) THEN
    NEW.corrige_le := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cours_rendus_proteger ON public.cours_rendus;
CREATE TRIGGER cours_rendus_proteger BEFORE INSERT OR UPDATE ON public.cours_rendus
  FOR EACH ROW EXECUTE FUNCTION public.proteger_rendu();

DROP POLICY IF EXISTS "Quiz : lecture" ON public.cours_quiz;
CREATE POLICY "Quiz : lecture" ON public.cours_quiz FOR SELECT TO authenticated
  USING (public.acces_cours(cours_id) = 'enseignant' OR (publie AND public.acces_cours(cours_id) IS NOT NULL));
DROP POLICY IF EXISTS "Quiz : gestion" ON public.cours_quiz;
CREATE POLICY "Quiz : gestion" ON public.cours_quiz FOR ALL TO authenticated
  USING (public.acces_cours(cours_id) = 'enseignant') WITH CHECK (public.acces_cours(cours_id) = 'enseignant');

DROP POLICY IF EXISTS "Corrigés : enseignant" ON public.cours_quiz_corriges;
CREATE POLICY "Corrigés : enseignant" ON public.cours_quiz_corriges FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.cours_quiz q WHERE q.id = quiz_id AND public.acces_cours(q.cours_id) = 'enseignant'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.cours_quiz q WHERE q.id = quiz_id AND public.acces_cours(q.cours_id) = 'enseignant'));

DROP POLICY IF EXISTS "Tentatives : lecture" ON public.cours_quiz_tentatives;
CREATE POLICY "Tentatives : lecture" ON public.cours_quiz_tentatives FOR SELECT TO authenticated
  USING (auteur_id = auth.uid() OR EXISTS (SELECT 1 FROM public.cours_quiz q WHERE q.id = quiz_id AND public.acces_cours(q.cours_id) = 'enseignant'));

DROP POLICY IF EXISTS "Questions : lecture" ON public.cours_questions;
CREATE POLICY "Questions : lecture" ON public.cours_questions FOR SELECT TO authenticated USING (public.acces_cours(cours_id) IS NOT NULL);
DROP POLICY IF EXISTS "Questions : écriture" ON public.cours_questions;
CREATE POLICY "Questions : écriture" ON public.cours_questions FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND public.acces_cours(cours_id) IS NOT NULL);
DROP POLICY IF EXISTS "Questions : modification" ON public.cours_questions;
CREATE POLICY "Questions : modification" ON public.cours_questions FOR UPDATE TO authenticated
  USING (auteur_id = auth.uid() OR public.acces_cours(cours_id) = 'enseignant');
DROP POLICY IF EXISTS "Questions : suppression" ON public.cours_questions;
CREATE POLICY "Questions : suppression" ON public.cours_questions FOR DELETE TO authenticated
  USING (auteur_id = auth.uid() OR public.acces_cours(cours_id) = 'enseignant');

-- Horodatage du cours et nom affiché du professeur (les profils ne sont pas lisibles par les étudiants)
ALTER TABLE public.cours ADD COLUMN IF NOT EXISTS professeur_nom TEXT;
CREATE OR REPLACE FUNCTION public.horodater_cours() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' OR NEW.professeur_id IS DISTINCT FROM OLD.professeur_id OR NEW.professeur_nom IS NULL THEN
    SELECT NULLIF(trim(concat_ws(' ', prenom, nom)), '') INTO NEW.professeur_nom FROM public.profils WHERE id = NEW.professeur_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cours_horodater ON public.cours;
CREATE TRIGGER cours_horodater BEFORE INSERT OR UPDATE ON public.cours FOR EACH ROW EXECUTE FUNCTION public.horodater_cours();

-- -------------------------------------------------------------
-- 4. QUIZ : correction automatique côté serveur (les réponses restent secrètes)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.soumettre_quiz(p_quiz UUID, p_reponses JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q public.cours_quiz%ROWTYPE;
  v_corr JSONB;
  v_acces TEXT;
  v_faites INT;
  v_score NUMERIC := 0;
  v_total NUMERIC := 0;
  v_pts NUMERIC;
  v_donne JSONB;
  v_bon JSONB;
  i INT;
  v_nom TEXT;
BEGIN
  SELECT * INTO q FROM public.cours_quiz WHERE id = p_quiz;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quiz introuvable.'; END IF;
  v_acces := public.acces_cours(q.cours_id);
  IF v_acces IS NULL OR (NOT q.publie AND v_acces <> 'enseignant') THEN RAISE EXCEPTION 'Ce quiz ne vous est pas ouvert.'; END IF;
  SELECT count(*) INTO v_faites FROM public.cours_quiz_tentatives WHERE quiz_id = p_quiz AND auteur_id = auth.uid();
  IF v_acces <> 'enseignant' AND v_faites >= q.tentatives_max THEN RAISE EXCEPTION 'Vous avez utilisé toutes vos tentatives pour ce quiz.'; END IF;
  SELECT reponses INTO v_corr FROM public.cours_quiz_corriges WHERE quiz_id = p_quiz;
  v_corr := COALESCE(v_corr, '[]'::JSONB);

  FOR i IN 0 .. jsonb_array_length(q.questions) - 1 LOOP
    v_pts := COALESCE(NULLIF(q.questions -> i ->> 'points', '')::NUMERIC, 1);
    v_total := v_total + v_pts;
    v_bon := COALESCE(v_corr -> i, '[]'::JSONB);
    v_donne := COALESCE(p_reponses -> i, '[]'::JSONB);
    -- Points accordés si l'ensemble des choix cochés est exactement celui des bonnes réponses
    IF jsonb_typeof(v_donne) = 'array' AND jsonb_array_length(v_bon) > 0
       AND (SELECT COALESCE(array_agg(x ORDER BY x), '{}') FROM (SELECT DISTINCT jsonb_array_elements_text(v_donne)::INT AS x) a)
         = (SELECT COALESCE(array_agg(x ORDER BY x), '{}') FROM (SELECT DISTINCT jsonb_array_elements_text(v_bon)::INT AS x) b) THEN
      v_score := v_score + v_pts;
    END IF;
  END LOOP;

  SELECT trim(concat_ws(' ', prenom, nom)) INTO v_nom FROM public.profils WHERE id = auth.uid();
  INSERT INTO public.cours_quiz_tentatives (quiz_id, auteur_id, auteur_nom, reponses, score, total)
  VALUES (p_quiz, auth.uid(), v_nom, COALESCE(p_reponses, '[]'::JSONB), v_score, v_total);

  RETURN jsonb_build_object('score', v_score, 'total', v_total, 'corrige', v_corr,
    'restantes', GREATEST(0, q.tentatives_max - v_faites - 1));
END $$;
GRANT EXECUTE ON FUNCTION public.soumettre_quiz(UUID, JSONB) TO authenticated;

-- -------------------------------------------------------------
-- 5. NOTIFICATIONS : l'enseignant est prévenu (rendu, question) ; les étudiants aussi (nouveau devoir, réponse)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notifier_campus() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.cours%ROWTYPE;
  v_parent public.cours_questions%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'cours_rendus' THEN
    SELECT co.* INTO c FROM public.cours co JOIN public.cours_devoirs d ON d.cours_id = co.id WHERE d.id = NEW.devoir_id;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.corrige_le IS DISTINCT FROM OLD.corrige_le AND NEW.corrige_le IS NOT NULL THEN
        INSERT INTO public.notifications (destinataire_id, titre, message, lien)
        VALUES (NEW.auteur_id, 'Votre travail est corrigé', c.titre || CASE WHEN NEW.note IS NOT NULL THEN ' : note ' || NEW.note ELSE ' : appréciation du professeur' END, '/classe/cours/' || c.id || '?onglet=devoirs');
      END IF;
    ELSIF c.professeur_id IS DISTINCT FROM NEW.auteur_id THEN
      INSERT INTO public.notifications (destinataire_id, titre, message, lien)
      VALUES (c.professeur_id, 'Nouveau travail rendu', COALESCE(NEW.auteur_nom, 'Un étudiant') || ' a rendu un travail : ' || c.titre, '/classe/cours/' || c.id || '?onglet=devoirs');
    END IF;
  ELSIF TG_TABLE_NAME = 'cours_questions' THEN
    SELECT * INTO c FROM public.cours WHERE id = NEW.cours_id;
    IF NEW.parent_id IS NULL AND c.professeur_id IS DISTINCT FROM NEW.auteur_id THEN
      INSERT INTO public.notifications (destinataire_id, titre, message, lien)
      VALUES (c.professeur_id, 'Nouvelle question', COALESCE(NEW.auteur_nom, 'Un étudiant') || ' : ' || left(NEW.contenu, 120), '/classe/cours/' || c.id || '?onglet=questions');
    ELSIF NEW.parent_id IS NOT NULL THEN
      SELECT * INTO v_parent FROM public.cours_questions WHERE id = NEW.parent_id;
      IF v_parent.auteur_id IS DISTINCT FROM NEW.auteur_id THEN
        INSERT INTO public.notifications (destinataire_id, titre, message, lien)
        VALUES (v_parent.auteur_id, 'Réponse à votre question', c.titre || ' : ' || left(NEW.contenu, 120), '/classe/cours/' || c.id || '?onglet=questions');
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'cours_devoirs' THEN
    SELECT * INTO c FROM public.cours WHERE id = NEW.cours_id;
    IF c.publie THEN
      INSERT INTO public.notifications (destinataire_id, titre, message, lien)
      SELECT a.profil_id, 'Nouveau ' || CASE NEW.genre WHEN 'expose' THEN 'exposé' WHEN 'exercice' THEN 'exercice' WHEN 'projet' THEN 'projet' ELSE 'devoir' END,
             c.titre || ' : ' || NEW.titre, '/classe/cours/' || c.id || '?onglet=devoirs'
      FROM public.apprenants a
      WHERE a.profil_id IS NOT NULL AND a.statut = 'actif' AND (c.filiere_id IS NULL OR a.filiere_id = c.filiere_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cours_rendus_notifier ON public.cours_rendus;
CREATE TRIGGER cours_rendus_notifier AFTER INSERT OR UPDATE ON public.cours_rendus FOR EACH ROW EXECUTE FUNCTION public.notifier_campus();
DROP TRIGGER IF EXISTS cours_questions_notifier ON public.cours_questions;
CREATE TRIGGER cours_questions_notifier AFTER INSERT ON public.cours_questions FOR EACH ROW EXECUTE FUNCTION public.notifier_campus();
DROP TRIGGER IF EXISTS cours_devoirs_notifier ON public.cours_devoirs;
CREATE TRIGGER cours_devoirs_notifier AFTER INSERT ON public.cours_devoirs FOR EACH ROW EXECUTE FUNCTION public.notifier_campus();

-- -------------------------------------------------------------
-- 6. FICHIERS DU CAMPUS (stockage « messagerie », dossier cours/<cours>/<auteur>/…)
--    Fichiers de l'enseignant : lisibles par tout le cours ; travaux d'un étudiant : lui et l'enseignant.
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acces_fichier_partage(p_chemin TEXT, p_ecriture BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_parts TEXT[] := string_to_array(p_chemin, '/');
  v_id UUID;
  v_acces TEXT;
  v_prof UUID;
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
  IF v_parts[1] = 'cours' THEN
    v_acces := public.acces_cours(v_id);
    IF v_acces IS NULL THEN RETURN FALSE; END IF;
    IF p_ecriture OR v_acces = 'enseignant' OR v_parts[3] = auth.uid()::TEXT THEN RETURN TRUE; END IF;
    SELECT professeur_id INTO v_prof FROM public.cours WHERE id = v_id;
    RETURN v_parts[3] = v_prof::TEXT
      OR EXISTS (SELECT 1 FROM public.profils p WHERE p.id::TEXT = v_parts[3] AND p.role IN ('dg', 'admin', 'pedagogique', 'fondateur', 'principal'));
  END IF;
  RETURN FALSE;
END $$;
GRANT EXECUTE ON FUNCTION public.acces_fichier_partage(TEXT, BOOLEAN) TO authenticated;
