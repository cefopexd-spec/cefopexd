-- =============================================
-- CEFOLIVE — la visioconférence du CeFoPExD
-- Code de réunion court (ex. « kmb-rtx-quz ») pour rejoindre une session
-- depuis le site, l'application Windows / Linux ou l'application Android.
-- =============================================

-- Code lisible : 9 lettres sans ambiguïté (pas de i, l, o), groupées par 3
CREATE OR REPLACE FUNCTION public.code_visio() RETURNS TEXT
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  alphabet CONSTANT TEXT := 'abcdefghjkmnpqrstuvwxyz';
  c TEXT := '';
BEGIN
  FOR i IN 1..9 LOOP
    c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::INT, 1);
    IF i IN (3, 6) THEN c := c || '-'; END IF;
  END LOOP;
  RETURN c;
END $$;

ALTER TABLE public.sessions_live ADD COLUMN IF NOT EXISTS code TEXT;
UPDATE public.sessions_live SET code = public.code_visio() WHERE code IS NULL;
ALTER TABLE public.sessions_live ALTER COLUMN code SET DEFAULT public.code_visio();
ALTER TABLE public.sessions_live ALTER COLUMN code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_live_code_idx ON public.sessions_live (code);

-- Trouver une session par son code (tirets, espaces et majuscules ignorés) ou par un lien collé.
-- Ne renvoie que l'identifiant : les droits d'entrée restent vérifiés à la délivrance du jeton.
CREATE OR REPLACE FUNCTION public.session_par_code(p_code TEXT) RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v TEXT := lower(coalesce(p_code, ''));
  v_id UUID;
BEGIN
  -- Lien complet collé : …/rejoindre?code=xxx-xxx-xxx ou …/classe/<uuid>
  IF v ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' THEN
    SELECT id INTO v_id FROM public.sessions_live
    WHERE id = substring(v FROM '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')::UUID AND statut <> 'annulee';
    RETURN v_id;
  END IF;
  IF v ~ 'code=' THEN v := substring(v FROM 'code=([a-z-]+)'); END IF;
  v := regexp_replace(v, '[^a-z]', '', 'g');
  IF length(v) <> 9 THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM public.sessions_live
  WHERE replace(code, '-', '') = v AND statut <> 'annulee'
  LIMIT 1;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.session_par_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.session_par_code(TEXT) TO anon, authenticated;
