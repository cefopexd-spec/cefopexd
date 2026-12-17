-- Salle d'attente activée par défaut : l'organisateur accepte chaque participant avant son entrée.
ALTER TABLE public.sessions_live ALTER COLUMN salle_attente SET DEFAULT TRUE;

-- Toutes les réunions (une réunion terminée peut être rouverte par l'organisateur)
UPDATE public.sessions_live
SET salle_attente = TRUE
WHERE salle_attente = FALSE
  AND statut <> 'annulee';
