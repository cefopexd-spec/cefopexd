-- =============================================
-- CEFOPEXD TV : la chaîne du centre
-- Vidéos produites (compositions texte + images + vidéos), vidéos importées, œuvres des étudiants,
-- bandeau de messages défilants, diffusion en direct des événements publics.
-- =============================================

-- Qui gère la chaîne : direction, administration, webmaster, pédagogie, secrétariat
CREATE OR REPLACE FUNCTION public.peut_gerer_tv() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.a_role(ARRAY['dg', 'fondateur', 'principal', 'admin', 'webmaster', 'pedagogique', 'secretaire'])
$$;
GRANT EXECUTE ON FUNCTION public.peut_gerer_tv() TO authenticated, anon;

CREATE TABLE IF NOT EXISTS public.tv_contenus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  titre TEXT NOT NULL CHECK (length(trim(titre)) BETWEEN 2 AND 160),
  description TEXT,
  type TEXT NOT NULL DEFAULT 'composition' CHECK (type IN ('composition', 'video', 'image')),
  categorie TEXT NOT NULL DEFAULT 'centre' CHECK (categorie IN ('centre', 'filiere', 'etudiant', 'evenement', 'pub')),
  etiquette TEXT CHECK (etiquette IN ('une', 'actualite', 'nouveau')),
  composition JSONB,                 -- { scenes: [{ image, video, titre, texte, duree, couleur, animation }] }
  fichier_cle TEXT,                  -- vidéo ou image importée (R2 ou Supabase)
  fichier_stockage TEXT CHECK (fichier_stockage IN ('r2', 'supabase')),
  fichier_nom TEXT,
  fichier_mime TEXT,
  url_publique TEXT,                 -- image ou vidéo déjà publique (médiathèque du site)
  miniature TEXT,
  filiere TEXT,
  auteur_id UUID REFERENCES public.profils (id) ON DELETE SET NULL,
  auteur_nom TEXT,                   -- nom affiché (œuvre d'un étudiant)
  statut TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'en_attente', 'publie', 'masque')),
  ordre INT NOT NULL DEFAULT 0,
  vues INT NOT NULL DEFAULT 0,
  duree_s INT,
  publie_le TIMESTAMPTZ,
  CHECK (type <> 'composition' OR composition IS NOT NULL),
  CHECK (type = 'composition' OR fichier_cle IS NOT NULL OR url_publique IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS tv_contenus_liste_idx ON public.tv_contenus (statut, ordre DESC, publie_le DESC);
CREATE INDEX IF NOT EXISTS tv_contenus_fichier_idx ON public.tv_contenus (fichier_cle);
ALTER TABLE public.tv_contenus ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TV : lecture" ON public.tv_contenus;
CREATE POLICY "TV : lecture" ON public.tv_contenus FOR SELECT TO anon, authenticated
  USING (statut = 'publie' OR public.peut_gerer_tv() OR auteur_id = auth.uid());
DROP POLICY IF EXISTS "TV : gestion" ON public.tv_contenus;
CREATE POLICY "TV : gestion" ON public.tv_contenus FOR ALL TO authenticated
  USING (public.peut_gerer_tv()) WITH CHECK (public.peut_gerer_tv());
-- Un apprenant (ou un membre validé) propose son œuvre : elle attend la validation du centre
DROP POLICY IF EXISTS "TV : proposer une oeuvre" ON public.tv_contenus;
CREATE POLICY "TV : proposer une oeuvre" ON public.tv_contenus FOR INSERT TO authenticated
  WITH CHECK (auteur_id = auth.uid() AND statut = 'en_attente' AND categorie = 'etudiant' AND etiquette IS NULL
              AND EXISTS (SELECT 1 FROM public.profils p WHERE p.id = auth.uid() AND p.statut = 'valide'));
DROP POLICY IF EXISTS "TV : retirer sa proposition" ON public.tv_contenus;
CREATE POLICY "TV : retirer sa proposition" ON public.tv_contenus FOR DELETE TO authenticated
  USING (auteur_id = auth.uid() AND statut = 'en_attente');

CREATE OR REPLACE FUNCTION public.tv_horodater() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.statut = 'publie' AND NEW.publie_le IS NULL THEN NEW.publie_le := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tv_contenus_horodater ON public.tv_contenus;
CREATE TRIGGER tv_contenus_horodater BEFORE INSERT OR UPDATE ON public.tv_contenus
  FOR EACH ROW EXECUTE FUNCTION public.tv_horodater();

-- Nouvelle œuvre proposée : la gestion est prévenue ; œuvre publiée : l'auteur est prévenu
CREATE OR REPLACE FUNCTION public.tv_notifier() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.statut = 'en_attente' THEN
    INSERT INTO public.notifications (destinataire_id, titre, message, lien)
    SELECT p.id, 'CeFoPExD TV : œuvre à valider', coalesce(NEW.auteur_nom, 'Un apprenant') || ' propose « ' || NEW.titre || ' ».', '/gestion/tv?statut=en_attente'
    FROM public.profils p WHERE p.statut = 'valide' AND p.role IN ('dg', 'admin', 'webmaster', 'pedagogique');
  ELSIF TG_OP = 'UPDATE' AND NEW.statut = 'publie' AND OLD.statut = 'en_attente' AND NEW.auteur_id IS NOT NULL THEN
    PERFORM public.notifier_profil(NEW.auteur_id, 'Votre œuvre est publiée sur CeFoPExD TV', NEW.titre, '/tv?v=' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tv_contenus_notifier ON public.tv_contenus;
CREATE TRIGGER tv_contenus_notifier AFTER INSERT OR UPDATE OF statut ON public.tv_contenus
  FOR EACH ROW EXECUTE FUNCTION public.tv_notifier();

-- Compteur de vues (public)
CREATE OR REPLACE FUNCTION public.tv_vue(p_id UUID) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.tv_contenus SET vues = vues + 1 WHERE id = p_id AND statut = 'publie'
$$;
REVOKE ALL ON FUNCTION public.tv_vue(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tv_vue(UUID) TO anon, authenticated;

-- Bandeau de messages défilants (en haut ou en bas de l'écran TV)
CREATE TABLE IF NOT EXISTS public.tv_bandeau (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  texte TEXT NOT NULL CHECK (length(trim(texte)) BETWEEN 2 AND 300),
  position TEXT NOT NULL DEFAULT 'bas' CHECK (position IN ('haut', 'bas')),
  lien TEXT,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  ordre INT NOT NULL DEFAULT 0,
  fin TIMESTAMPTZ
);
ALTER TABLE public.tv_bandeau ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Bandeau TV : lecture" ON public.tv_bandeau;
CREATE POLICY "Bandeau TV : lecture" ON public.tv_bandeau FOR SELECT TO anon, authenticated
  USING ((actif AND (fin IS NULL OR fin > now())) OR public.peut_gerer_tv());
DROP POLICY IF EXISTS "Bandeau TV : gestion" ON public.tv_bandeau;
CREATE POLICY "Bandeau TV : gestion" ON public.tv_bandeau FOR ALL TO authenticated
  USING (public.peut_gerer_tv()) WITH CHECK (public.peut_gerer_tv());

-- Diffusion d'un événement public en direct sur CeFoPExD TV
ALTER TABLE public.sessions_live ADD COLUMN IF NOT EXISTS diffuser_tv BOOLEAN NOT NULL DEFAULT FALSE;

-- Direct en cours (ou à venir) diffusé sur la TV, lisible par tous
CREATE OR REPLACE FUNCTION public.tv_direct() RETURNS TABLE (id UUID, titre TEXT, theme TEXT, statut TEXT, debut TIMESTAMPTZ, code TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.titre, s.theme, s.statut, s.debut, s.code FROM public.sessions_live s
  WHERE s.diffuser_tv AND s.acces = 'public' AND s.statut IN ('en_direct', 'programmee')
    AND (s.statut = 'en_direct' OR s.debut BETWEEN now() - interval '1 day' AND now() + interval '14 days')
  ORDER BY (s.statut = 'en_direct') DESC, s.debut LIMIT 5
$$;
GRANT EXECUTE ON FUNCTION public.tv_direct() TO anon, authenticated;

-- =============================================
-- Contenus de départ : 4 vidéos de présentation et le bandeau
-- =============================================
INSERT INTO public.tv_contenus (id, titre, description, type, categorie, etiquette, statut, ordre, duree_s, miniature, composition) VALUES
('7f000000-0000-4000-8000-000000000001', 'Bienvenue au CeFoPExD',
 'Découvrez le Centre de Formation Professionnelle d''Excellence de Dévikinmé : ses ateliers, ses formateurs et sa vision.',
 'composition', 'centre', 'une', 'publie', 40, 36, '/images/campus-cefopexd.jpg',
 '{"scenes":[
   {"image":"/images/campus-cefopexd.jpg","titre":"Bienvenue au CeFoPExD","texte":"Centre de Formation Professionnelle d''Excellence de Dévikinmé","duree":6,"couleur":"#0B22D6","animation":"zoom"},
   {"image":"/images/batiment-cefopexd.jpg","titre":"Un centre au service de la jeunesse","texte":"Des formations pratiques, des ateliers équipés et un suivi personnalisé de chaque apprenant.","duree":7,"couleur":"#D01B00","animation":"glisse"},
   {"image":"/images/eleves-cefopexd.jpg","titre":"Apprendre un métier","texte":"Informatique · Mécatronique · Agro-alimentaire · Énergie renouvelable · Langue allemande · Formations courtes","duree":8,"couleur":"#138800","animation":"zoom"},
   {"image":"/images/filiere-mecatronique-atelier.jpg","titre":"La pratique avant tout","texte":"Des stages en entreprise et des projets concrets pour être prêt dès la sortie.","duree":7,"couleur":"#E08F00","animation":"glisse"},
   {"image":"/images/campus-cefopexd.jpg","titre":"Ensemble pour une jeunesse compétente","texte":"et un avenir meilleur ! · www.cefopexd.com · +228 70 88 13 06","duree":8,"couleur":"#0B22D6","animation":"fixe"}
 ]}'::JSONB),
('7f000000-0000-4000-8000-000000000002', 'Informatique appliquée et Mécatronique',
 'Deux filières techniques de 2 ans pour devenir développeur, technicien réseau, automaticien ou technicien de maintenance.',
 'composition', 'filiere', 'nouveau', 'publie', 30, 34, '/images/filiere-informatique.jpg',
 '{"scenes":[
   {"image":"/images/filiere-informatique.jpg","titre":"Informatique appliquée","texte":"2 ans pour maîtriser les outils numériques et devenir un technicien recherché.","duree":7,"couleur":"#0B22D6","animation":"zoom"},
   {"image":"/images/filiere-informatique.jpg","titre":"Ce que vous apprenez","texte":"Programmation · Réseaux et systèmes · Bases de données · Sécurité · Sites web et applications","duree":7,"couleur":"#0B22D6","animation":"glisse"},
   {"image":"/images/filiere-mecatronique-atelier.jpg","titre":"Mécatronique","texte":"Mécanique, électronique et informatique : les techniciens polyvalents de l''industrie.","duree":7,"couleur":"#D01B00","animation":"zoom"},
   {"image":"/images/filiere-mecatronique-atelier.jpg","titre":"Vos futurs métiers","texte":"Développeur web · Technicien réseau · Automaticien · Électromécanicien · Technicien de maintenance","duree":7,"couleur":"#D01B00","animation":"glisse"},
   {"image":"/images/eleves-cefopexd.jpg","titre":"Inscrivez-vous","texte":"Pré-inscription en ligne sur www.cefopexd.com","duree":6,"couleur":"#0B22D6","animation":"fixe"}
 ]}'::JSONB),
('7f000000-0000-4000-8000-000000000003', 'Agro-alimentaire et Énergie renouvelable',
 'Transformer les produits locaux et installer les systèmes solaires : deux filières de 18 mois tournées vers l''avenir.',
 'composition', 'filiere', 'actualite', 'publie', 20, 34, '/images/filiere-energie.jpg',
 '{"scenes":[
   {"image":"/images/filiere-agro.jpg","titre":"Agro-alimentaire","texte":"Transformer, conserver et valoriser les produits agricoles locaux, selon les normes d''hygiène et de qualité.","duree":7,"couleur":"#138800","animation":"zoom"},
   {"image":"/images/filiere-agro.jpg","titre":"18 mois de formation","texte":"Transformation · Hygiène et qualité (HACCP) · Conditionnement · Gestion d''une unité · Entrepreneuriat agricole","duree":7,"couleur":"#138800","animation":"glisse"},
   {"image":"/images/filiere-energie.jpg","titre":"Énergie renouvelable","texte":"Installer et entretenir les systèmes solaires et éoliens pour la transition énergétique.","duree":7,"couleur":"#E08F00","animation":"zoom"},
   {"image":"/images/filiere-energie.jpg","titre":"Vos futurs métiers","texte":"Installateur solaire · Technicien en énergies renouvelables · Électricien · Auditeur énergétique","duree":7,"couleur":"#E08F00","animation":"glisse"},
   {"image":"/images/campus-cefopexd.jpg","titre":"Rejoignez le CeFoPExD","texte":"www.cefopexd.com · +228 70 88 13 06 · +228 79 95 20 20","duree":6,"couleur":"#138800","animation":"fixe"}
 ]}'::JSONB),
('7f000000-0000-4000-8000-000000000004', 'Inscriptions ouvertes : langue allemande et formations courtes',
 'Allemand du niveau A1 au B2 avec préparation aux examens, et modules courts en artisanat et en informatique.',
 'composition', 'pub', 'une', 'publie', 35, 32, '/images/eleves-cefopexd.jpg',
 '{"scenes":[
   {"image":"/images/eleves-cefopexd.jpg","titre":"Inscriptions ouvertes","texte":"La nouvelle rentrée se prépare au CeFoPExD.","duree":6,"couleur":"#D01B00","animation":"zoom"},
   {"image":"/images/eleves-cefopexd.jpg","titre":"Langue allemande","texte":"Du niveau A1 au niveau B2, avec une préparation aux examens certifiants.","duree":7,"couleur":"#0B22D6","animation":"glisse"},
   {"image":"/images/batiment-cefopexd.jpg","titre":"Formations courtes","texte":"Des modules en artisanat et en informatique pour acquérir vite de nouvelles compétences.","duree":7,"couleur":"#138800","animation":"zoom"},
   {"image":"/images/campus-cefopexd.jpg","titre":"Pré-inscrivez-vous en ligne","texte":"www.cefopexd.com · Rue Okeloukoutou, Lomé · +228 70 88 13 06","duree":7,"couleur":"#D01B00","animation":"fixe"}
 ]}'::JSONB)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tv_bandeau (id, texte, position, lien, ordre) VALUES
('7f100000-0000-4000-8000-000000000001', 'Inscriptions ouvertes au CeFoPExD : pré-inscrivez-vous en ligne sur www.cefopexd.com', 'bas', '/inscription', 30),
('7f100000-0000-4000-8000-000000000002', 'Informatique · Mécatronique · Agro-alimentaire · Énergie renouvelable · Langue allemande · Formations courtes', 'bas', '/filieres', 20),
('7f100000-0000-4000-8000-000000000003', 'Suivez les événements du centre en direct sur CeFoPExD TV', 'haut', '/tv', 10)
ON CONFLICT (id) DO NOTHING;
