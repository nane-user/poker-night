[README.md](https://github.com/user-attachments/files/35770580/README.md)
# Poker Night

Application web de gestion de tournois de poker, pensée pour les soirées privées et les clubs. Elle permet de créer un tournoi, de partager un code d'accès aux joueurs et de suivre son déroulement en temps réel depuis un téléphone, une tablette ou un ordinateur.

## Fonctionnalités

- Création et configuration d'un tournoi : nombre maximal de joueurs, stack initial, niveaux de blinds et durée.
- Gestion des pauses et des recaves (avec limites configurables).
- Accès des joueurs à un tournoi à l'aide d'un code.
- Interface d'administration protégée par un secret dédié.
- Suivi du tournoi en direct : chronomètre, niveaux, joueurs et stacks.
- Gestion des joueurs : ajout, élimination, réintégration et recave.
- Tirage au sort des places et répartition aux tables.
- Prizepool et répartition des gains configurables.
- Synchronisation en temps réel via Supabase, avec reconnexion et rechargement de secours.
- Avatars, QR code de partage et préférences conservées localement sur l'appareil.
- Interface responsive adaptée aux mobiles.

## Technologies

- HTML, CSS et JavaScript natif avec modules ES.
- [Supabase](https://supabase.com/) : base de données PostgreSQL, authentification anonyme, fonctions RPC et Realtime.
- Bibliothèques chargées à la demande depuis jsDelivr :
  - `@supabase/supabase-js`
  - `qrcode`

Aucun outil de compilation n'est nécessaire : l'application est servie comme un site statique.

## Structure du projet

```text
.
├── index.html           # Point d'entrée HTML
├── style.css            # Styles généraux
├── dashboard.css        # Styles de l'interface tournoi
├── app.js               # Navigation, accueil, création et lobby
├── dashboard.js         # Tableau de bord et actions du tournoi
├── api.js               # Client Supabase, RPC et synchronisation
├── config.js            # URL et clé publique Supabase
├── avatar-picker.js     # Sélection des avatars
├── avatars.js           # Catalogue des avatars
├── themes.js             # Préférences de thème
├── qr.js                 # Génération du QR code
├── wake.js               # Maintien de l'écran actif si pris en charge
└── wheel.js              # Roue / tirage d'avatar
```

## Configuration Supabase

Le projet nécessite un backend Supabase déjà initialisé avec les tables, politiques de sécurité, fonctions SQL et publications Realtime attendues par le code.

### 1. Renseigner les identifiants

Dans `config.js`, configurez les paramètres de votre projet :

```js
export const SUPABASE_URL = "https://VOTRE-PROJET.supabase.co";
export const SUPABASE_ANON_KEY = "VOTRE_CLE_PUBLISHABLE_OU_ANON";
```

La clé `publishable` (ou l'ancienne clé `anon`) est destinée à être utilisée côté navigateur. **N'ajoutez jamais une clé `service_role` ou une clé secrète dans le dépôt ou dans le code client.**

La clé publique n'est pas une protection d'accès : la sécurité doit être assurée côté Supabase par les politiques RLS et par les contrôles des fonctions SQL.

### 2. Activer l'authentification anonyme

Dans le tableau de bord Supabase, activez les connexions anonymes dans les paramètres d'authentification (Authentication / Sign In Providers). L'application crée une session anonyme pour identifier chaque appareil/joueur.

### 3. Vérifier la base de données et les droits

Le code client utilise notamment les tables suivantes :

- `tournaments`
- `players`
- `blind_levels`

Il appelle également des fonctions PostgreSQL via RPC, notamment :

- `create_tournament`, `join_tournament`, `claim_admin`, `is_admin`
- `admin_start`, `admin_next_level`, `tick_tournament`
- `admin_add_player`, `admin_remove_player`, `admin_eliminate`, `admin_reinstate`
- `admin_rebuy`, `rebuy_me`, `eliminate_me`
- `admin_draw_seats`, `admin_set_prize`, `admin_set_rebuy_limit`
- `admin_upsert_level`, `admin_finish`
- `set_avatar`, `spin_avatar`, `set_my_stack`, `adjust_my_stack`
- `get_server_time`

La liste ci-dessus n'est pas un script d'installation : les définitions SQL et les politiques de sécurité doivent être présentes dans votre projet Supabase. Elles ne sont pas fournies dans ce dépôt.

Activez également Realtime pour les tables suivies par l'application (`tournaments`, `players` et `blind_levels`) et vérifiez les autorisations de lecture/écriture associées aux utilisateurs anonymes.

## Lancement en local

Les modules JavaScript ES doivent être servis via HTTP(S), et non ouverts directement avec `file://`.

Par exemple, avec Python :

```bash
python -m http.server 8000
```

Puis ouvrez [http://localhost:8000](http://localhost:8000).

Vous pouvez aussi utiliser l'extension Live Server de Visual Studio Code.

## Déploiement

L'application peut être hébergée sur un service statique compatible avec les fichiers HTML, CSS et JavaScript, par exemple GitHub Pages, Netlify ou Vercel.

### GitHub Pages

1. Poussez les fichiers du projet à la racine du dépôt GitHub.
2. Ouvrez **Settings → Pages**.
3. Dans **Build and deployment**, choisissez **Deploy from a branch**.
4. Sélectionnez la branche à publier et le dossier `/ (root)`.
5. Enregistrez puis attendez la fin du déploiement.
6. Ouvrez l'URL fournie par GitHub Pages.

Vérifiez que `config.js` contient les identifiants du bon projet Supabase avant la mise en ligne.

## Utilisation

1. Ouvrez l'application et créez un tournoi.
2. Configurez les paramètres et les niveaux de blinds.
3. Partagez le code du tournoi ou son QR code aux participants.
4. Les joueurs rejoignent le tournoi avec leur pseudo.
5. L'administrateur récupère l'administration avec le secret défini lors de la création.
6. Lancez le tournoi et gérez les joueurs depuis le tableau de bord.

## Notes de sécurité et d'exploitation

- Ne publiez jamais de clé Supabase `service_role` ou de secret administrateur.
- Protégez les fonctions RPC avec des contrôles côté serveur et des politiques RLS adaptées.
- La clé publique présente dans `config.js` peut être visible par les visiteurs ; c'est normal uniquement si les règles Supabase sont correctement configurées.
- Les informations de reprise et certaines préférences sont stockées dans le `localStorage` du navigateur : elles ne sont pas partagées entre appareils.
- Une connexion Internet et un projet Supabase actif sont nécessaires pour les fonctions synchronisées.
- Testez les parcours de création, de participation et d'administration avec plusieurs sessions avant une utilisation en conditions réelles.

## Licence

Aucune licence n'est spécifiée dans le dépôt à ce stade. Ajoutez un fichier `LICENSE` si vous souhaitez définir explicitement les conditions de réutilisation et de distribution.
