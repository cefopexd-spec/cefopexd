-- =============================================
-- CEFOCHAT — la messagerie propre au CeFoPExD
-- Le site ne cite plus aucune application extérieure : les textes enregistrés
-- dans le Studio (version publiée et brouillon) renvoient vers CeFoPExD Chat.
-- Seules ces phrases exactes sont remplacées ; les adresses des images ne changent pas.
-- =============================================
UPDATE public.site_contenu
SET donnees = replace(replace(replace(donnees::TEXT,
      'Notre équipe vous répond par téléphone, par e-mail ou sur WhatsApp.',
      'Notre équipe vous répond par téléphone, par e-mail ou sur CeFoPExD Chat, la messagerie du centre.'),
      'Pour une réponse rapide, appelez-nous ou écrivez-nous sur WhatsApp.',
      'Pour une réponse rapide, appelez-nous ou écrivez-nous sur CeFoPExD Chat, la messagerie du centre.'),
      'des liens vers des sites tiers (Google, réseaux sociaux, WhatsApp)',
      'des liens vers des sites tiers (réseaux sociaux, services de connexion)')::JSONB
WHERE donnees::TEXT ILIKE '%WhatsApp%';
