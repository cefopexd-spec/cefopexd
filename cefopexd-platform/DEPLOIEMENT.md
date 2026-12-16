# Déploiement de la plateforme CeFoPExD

Ce guide liste les comptes, les variables et les réglages nécessaires pour la plateforme :
site public, gestion, pointage QR, classe virtuelle, messagerie et appels.

## 1. Comptes à créer ou vérifier

| Service | Rôle | Où |
|---|---|---|
| **GitHub** | Code source (dépôt `cefopexd`) | github.com |
| **Vercel** | Hébergement, déploiement automatique à chaque `git push` | vercel.com |
| **Supabase** | Base de données, comptes, temps réel, stockage de secours | supabase.com |
| **LiveKit Cloud** | Vidéo : classes en ligne, réunions, directs, appels | cloud.livekit.io |
| **Cloudflare R2** | Fichiers : pièces jointes, supports de cours, enregistrements | dash.cloudflare.com |
| **Resend** (facultatif) | Envoi des e-mails | resend.com |
| **Anthropic** (facultatif) | Robot de réponse automatique | console.anthropic.com |

## 2. Variables d'environnement sur Vercel

Vercel > projet > **Settings > Environment Variables** (cochez Production, Preview et Development) :

| Variable | Obligatoire | Valeur |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | oui | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | oui | Clé `anon` (Supabase > Settings > API) |
| `SUPABASE_SERVICE_ROLE_KEY` | oui | Clé `service_role`. Elle sert au webhook LiveKit et aux e-mails ; elle doit rester secrète. |
| `NEXT_PUBLIC_SITE_URL` | oui | `https://cefopexd.com` (ou l'adresse Vercel) |
| `NEXT_PUBLIC_SITE_NAME` | oui | `CeFoPExD` |
| `LIVEKIT_URL` | pour la vidéo | `wss://<projet>.livekit.cloud` |
| `LIVEKIT_API_KEY` | pour la vidéo | Clé API LiveKit |
| `LIVEKIT_API_SECRET` | pour la vidéo | Secret API LiveKit |
| `R2_ACCOUNT_ID` | pour R2 | Identifiant du compte Cloudflare |
| `R2_ACCESS_KEY_ID` | pour R2 | Jeton d'API R2 |
| `R2_SECRET_ACCESS_KEY` | pour R2 | Secret du jeton R2 |
| `R2_BUCKET` | pour R2 | `cefopexd-fichiers` |
| `RESEND_API_KEY` | facultatif | Clé Resend |
| `ANTHROPIC_API_KEY` | facultatif | Clé du robot |

Après tout ajout ou changement de variable : **Deployments > ⋯ > Redeploy**.

Pour contrôler la configuration, ouvrez `https://<votre-site>/api/sante`. La page indique
pour chaque service `ok`, `absente` ou `invalide`, sans jamais afficher les clés.

## 3. LiveKit Cloud

1. Créez un projet sur cloud.livekit.io.
2. **Settings > Keys** : créez une clé, puis copiez l'URL `wss://…`, la clé et le secret dans Vercel.
3. **Settings > Webhooks** : ajoutez l'URL `https://<votre-site>/api/livekit/webhook` avec la même clé API.
   Le webhook met à jour les statuts « en direct » et « terminé », les présences en classe, les appels
   manqués et les enregistrements.
4. Enregistrements (facultatif) : ils sont déposés automatiquement dans R2 au format MP4.
   Il faut donc que R2 soit configuré.

## 4. Cloudflare R2

1. **R2 > Créer un bucket** nommé `cefopexd-fichiers`, sans accès public.
2. **R2 > Gérer les jetons d'API R2 > Créer un jeton**, avec la permission « Lecture et écriture d'objets »
   limitée à ce bucket. Copiez l'Account ID, l'Access Key ID et le Secret dans Vercel.
3. **Bucket > Paramètres > Stratégie CORS** : collez la règle ci-dessous, en remplaçant les domaines par les vôtres.

```json
[
  {
    "AllowedOrigins": ["https://cefopexd.com", "https://www.cefopexd.com", "https://cefopexd.vercel.app"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Sans R2, la plateforme fonctionne quand même : les fichiers vont dans Supabase Storage
(bucket `messagerie`, 50 Mo maximum par fichier).

## 5. Supabase

- La migration `supabase/migrations/20261216090000_pointage_classes_messagerie.sql` crée :
  - le pointage ;
  - la classe virtuelle et les clés d'accès ;
  - la nouvelle messagerie (groupes, réactions, pièces jointes, appels) ;
  - le rôle `fondateur` ;
  - le bucket `messagerie`.
- **Authentication > URL Configuration** : ajoutez l'adresse du site dans « Site URL » et dans « Redirect URLs ».
- **Database > Replication** : la migration ajoute déjà les tables au temps réel. Vérifiez que `chat_messages`,
  `conversation_membres`, `appels`, `pointages` et `sessions_live` apparaissent dans `supabase_realtime`.

## 6. Mise en route du pointage

1. Gestion > **Pointage > Réglages** : réglez les heures d'arrivée et de départ, la tolérance, les jours ouvrés
   et, si vous le souhaitez, la zone GPS du centre (coordonnées et rayon).
2. Indiquez aussi les horaires propres à chaque filière et le service de chaque membre du personnel.
3. À l'accueil, sur une tablette ou un écran : connectez un compte DG, admin ou secrétariat, puis ouvrez
   `/pointage/borne` en plein écran. Le QR code change automatiquement.
4. Chaque personne scanne le QR avec son téléphone, après s'être connectée à son compte. Sans téléphone,
   elle présente son badge imprimé (Gestion > Pointage > Badges) à la caméra de la borne.

## 7. Classe virtuelle

- Les professeurs et la direction programment les sessions sur `/classe/programmer`.
- Le lien d'une session (`/classe/<id>`) peut être partagé. Selon le réglage d'accès, il est réservé
  à une filière, au personnel, aux membres, aux invités ou ouvert au public.
- Les **clés d'accès** (`CEF-XXXX-XXXX`) se génèrent dans Gestion > Classes. L'apprenant saisit sa clé sur `/classe`.
