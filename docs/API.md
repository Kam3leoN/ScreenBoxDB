# API — ScreenBox DB

Contrat vivant. En cas d’écart, le code (`serveur/app.ts`, `serveur/lecture.ts`) fait foi ; corriger ce document dans la même tâche.

## Lecture publique

Sans compte. CORS ouvert. GET / HEAD / OPTIONS seulement.

| Adresse | Paramètres |
| --- | --- |
| `/api2/jeuRecherche.php` | `recherche`, `systeme` facultatif ; 30 jeux au plus |
| `/api2/jeuInfos.php` | `gameid`, ou `systeme` + `romnom`, ou `crc` / `md5` / `sha1` |
| `/api2/systemesListe.php` | |
| `/api2/fabricantsListe.php` | fabricants et nombre de systèmes |
| `/api2/developpeursListe.php` | développeurs et nombre de jeux |
| `/api2/editeursListe.php` | éditeurs et nombre de jeux |
| `/api2/fabricantInfos.php` | `id` |
| `/api2/developpeurInfos.php` | `id` |
| `/api2/editeurInfos.php` | `id` |
| `/api2/mediaJeu.php` | `media` (identifiant média de jeu) |
| `/api2/mediaSociete.php` | `media` (identifiant média de société) |
| `/api2/mediaSysteme.php` | `media` (identifiant média de système). SVG et AI : session premium ou admin |
| `/api2/genresListe.php` | genres (`id`, `nomcourt`, `parentid`, `principale`, `noms[]`, `jeux`, `jeux_recenses`, `medias[]`) |
| `/api2/genreInfos.php` | `id` ; le genre, `parent`, `sousgenres`, `systemes`, `jeux_liste` (200 au plus) |
| `/api2/mediaGenre.php` | `media` (identifiant média de genre). SVG : session premium ou admin |
| `/api2/ssinfraInfos.php` | état et plafonds |
| `/api2/export` | `format=json` ou `csv`, `curseur`, `limite` |
| `/api2/manifest` | `curseur`, `limite` |

Erreur : `{"header":{"APIversion":"2.0","success":"false","error":"…"},"code":"SBDB-…"}`.

## Administration

Préfixe `/api/admin`. Session cookie + `X-CSRF` + origine, ou `Authorization: Bearer` limité à l’envoi de fiches.

Les fiches de rôles : `GET/POST /fabricants|developpeurs|editeurs`, `GET/PUT/DELETE …/:id`.

Le catalogue : `GET /compagnies?recherche&alpha&page`, `GET/POST /compagnies`, `GET/PUT/DELETE /compagnies/:id`.

Les fichiers de jeu : `GET /roms?recherche&systeme&alpha&dump&langue&page` (empreintes seulement, aucun fichier ROM). `systeme` est l’identifiant stable du système (`super-nes`), pas son nom affiché. `GET /systemes` rend aussi `jeux` et `roms` pour chaque système. `GET /jeux` accepte aussi `dump`, `langue` (`multi`, `mono`, `sans`, ou un code `en`…) et `genre`. `GET /genres` liste les 157 genres (noms traduits, médias, jeux de la base, jeux recensés) et `libres`, les genres écrits sur des fiches sans équivalent dans la liste. `GET /genres/:id` rend la fiche d’un genre : sous-genres, systèmes, jeux. `GET /jeux?genre=<identifiant>` reconnaît le genre dans toutes ses langues ; un texte reste comparé tel quel. Les listes `jeux`, `roms` et `compagnies` rendent aussi `lettres` (compte par initiale).

Un membre connecté lit le catalogue (`jeux`, `systemes`, `compagnies`, `roms`, `genres`, `genres/:id`). Journal, export, tableau de consommation et écritures restent réservés à l’administrateur.

Connexion : `POST /connexion`. Inscription publique : `POST /inscription` (`identifiant`, `nom`, `email`, `motdepasse` ; rôle toujours `membre`, origine exigée). Compte : `GET/PUT /compte`, `POST /compte/motdepasse`, `POST /compte/avatar` (PNG / JPEG / WebP, 1 Mo), `GET /avatar/:id`, `GET/POST /compte/listes`, `DELETE /compte/listes/:jeu/favori|souhait`, `GET /compte/jeux?q=`, `GET /compte/jeu/:id`. Membres (admin) : `GET /membres`, `PUT /membres/:id` (rôle ou activation ; désactiver inscrit la liste noire). Liste noire (admin) : `GET/POST /liste-noire`, `DELETE /liste-noire/:id`.
Amitiés (tout membre connecté) : `GET /amis`, `GET /amis/cherche?q=`, `POST /amis`, `POST /amis/:id/accepter`, `POST /amis/:id/refuser`, `DELETE /amis/:id`.

Médias système : `GET /systemes/:id`, `POST /systemes/:id/medias`, `POST /systemes/:id/medias/fin`, `DELETE /medias-systemes/:id`.

`POST /roms/lot` : `{ systeme, fichiers: [{ nom, taille, crc, md5, sha1 }] }` — crée ou ignore des fiches. Aucun octet de ROM.

`GET …/:id` rend la fiche, ses systèmes et ses jeux.

## Écriture ScreenBox

Voir `README.md` : `POST /api/admin/valider` puis envoi des médias puis `POST /api/admin/valider/fin`.
