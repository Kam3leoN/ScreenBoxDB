# État — ScreenBox DB

Mis à jour au fil des tâches. Ne pas inventer une mesure.

## En place

- API publique api2 : jeux, systèmes, listes et fiches de fabricants / développeurs / éditeurs, médias de jeux et de sociétés, export, manifeste.
- Administration : connexion, inscription membre, fiches, systèmes, compagnies (catalogue + rôles), ROMs (empreintes), journal, import / export, quotas. Seul un admin change le rôle ou l’accès d’un compte. Espace Compte : profil (avatar, statut), favoris, souhaits, amis ; sous-menu Membres et liste noire pour l’admin. Interface k3ui (Google Sans Flex).
- Import local ZIP / dossier : CRC, MD5, SHA-1 calculés dans le navigateur, `POST /roms/lot`. La démo locale ne crée plus de jeux inventés.
- Postgres Neon + bucket `medias`. Migrations `001` à `006_lanceurs_amis.sql` appliquées en ligne. `007_profil_listes_noir.sql` est écrite, pas encore migrée en production.
- Noms de lanceurs : 154 systèmes reliés (Recalbox, RetroPie, LaunchBox, Hyperspin, TheGamesDB).
- Catalogue des compagnies importé : 43 309 fiches. 49 fabricants reliés, 45 logos de fabricants. 32 fiches sans correspondance exacte (dont les catégories Ports, Arcade, etc.).
- Parseur HTML et scripts `npm run societes` / `npm run societes:roles` (hôtes bornés).
- Tests Vitest : lecture, administration, sociétés, parseur HTML, garde-fou, injection, profil / listes / liste noire.

## En cours / à suivre

- Catalogue des compagnies : `scrap_compagnies.bat` à la racine de ScreenBoxWeb (rythme prudent, reprise).
- Logos du catalogue entier : `npm run societes -- --logos-catalogue` (dizaines de milliers d’appels).
- Jeux en production : le catalogue se remplit quand ScreenBox valide des fiches. Les listes développeurs / éditeurs restent vides tant qu’aucun jeu n’est validé.

## Mesures

- Catalogue : 918 pages, 0 erreur, 43 309 fiches `compagnies` avec `ss_id`.
- Fabricants : 49 reliés, 45 médias logo. Nintendo n° 286 (2030 édités, 854 développés). The 3DO Company n° 3146.
- Les chiffres d’usage se lisent dans l’administration (accueil) ou `GET /api2/ssinfraInfos.php`. Ne pas recopier de secret.
