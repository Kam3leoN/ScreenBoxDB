# État — ScreenBox DB

Mis à jour au fil des tâches. Ne pas inventer une mesure.

## En place

- API publique api2 : jeux, systèmes, listes et fiches de fabricants / développeurs / éditeurs, médias de jeux et de sociétés, export, manifeste.
- Administration : connexion, inscription membre, fiches, systèmes, compagnies (catalogue + rôles), ROMs (empreintes), journal, import / export, quotas. La page ROMs compte les fichiers par système ; un système choisi affiche sa liste. L’URL garde l’identifiant (`game-boy`), pas le nom affiché. Seul un admin change le rôle ou l’accès d’un compte. Espace Compte : profil (avatar, statut), favoris, souhaits, amis ; sous-menu Membres et liste noire pour l’admin. Interface k3ui 3.0.1 : rail ou barre de navigation selon la largeur, top app bar, cartes, listes, puces, icônes Material Symbols locales.
- Import local ZIP / dossier : CRC, MD5, SHA-1 calculés dans le navigateur, `POST /roms/lot`. La démo locale ne crée plus de jeux inventés.
- Postgres Neon + bucket `medias`. Migrations `001` à `011_sorties_date.sql` appliquées en ligne.
- Genres (rail « Genres ») : 157 genres, noms en 6 langues, relevé du 30/12/2026 dans `donnees/genres.json` ; migrations `008_genres.sql` et `009_genres_colonnes.sql`, API api2 (`genresListe`, `genreInfos`, `mediaGenre`), script `npm run genres` pour les médias.
- Noms de lanceurs : 154 systèmes reliés (Recalbox, RetroPie, LaunchBox, Hyperspin, TheGamesDB).
- Catalogue des compagnies importé : 43 309 fiches. 49 fabricants reliés, 45 logos de fabricants. 32 fiches sans correspondance exacte (dont les catégories Ports, Arcade, etc.).
- Parseur HTML et scripts `npm run societes` / `npm run societes:roles` (hôtes bornés).
- Tests Vitest : lecture, administration, sociétés, parseur HTML, garde-fou, injection, profil / listes / liste noire, genres.

## En cours / à suivre

- Genres : renseigner `SOURCE_CATALOGUE` dans `.env.local` avant un nouvel import de médias.

- Catalogue des compagnies : `compagnies.bat` à la racine de ScreenBoxDB (`npm run compagnies -- --prudent`) : liste, fiches (pays, année, site, notes) et tous les médias. Reprise `.scrape-compagnies.json`. Scrape `--tout` lancé le 30/12/2026 (migration 010 déjà appliquée).
- Jeux et ROM d’une plateforme : `gamesRoms.bat` demande l’identifiant du système (ex. 9), puis `npm run jeux-roms -- --plateforme <id>`. Catalogue complet (jeux + ROM, y compris hors-jeu). Médias : wheel, sstitle, ss, box-2D, video-normalized. Métadonnées : toutes les langues, dates de sortie, joueurs, note, genre, éditeur, développeur. Progression console (compteur, %, reste estimé) pendant les listes, les fiches et les médias. Reprise `.scrape-jeux-<id>.json`. Pas encore lancé.
- Logos du catalogue entier : inclus dans `--tout` ; sinon `npm run societes -- --logos-catalogue`.
- Jeux en production : le catalogue se remplit quand ScreenBox valide des fiches. Les listes développeurs / éditeurs restent vides tant qu’aucun jeu n’est validé.

## Mesures

- Genres (30/12/2026) : 157, dont 31 principaux et 126 sous-genres. Médias relevés : 125 pictogrammes, 131 logos monochromes PNG, 132 SVG, 52 fonds d’écran ; aucun « logo » ni « logo vectoriel » couleur n’existe pour les genres.
- Genres en production : 440 médias rangés, 0 refus, 0 erreur (30/12/2026).

- Catalogue : 918 pages, 0 erreur, 43 309 fiches `compagnies` avec `ss_id`.
- Fabricants : 49 reliés, 45 médias logo. Nintendo n° 286 (2030 édités, 854 développés). The 3DO Company n° 3146.
- Les chiffres d’usage se lisent dans l’administration (accueil) ou `GET /api2/ssinfraInfos.php`. Ne pas recopier de secret.
