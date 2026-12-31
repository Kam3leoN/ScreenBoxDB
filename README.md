# ScreenBox DB

La base de fiches de jeux en ligne de ScreenBox : lecture libre au format api2, écriture réservée à Kam3leoN. ScreenBox ne s’y connecte pas tout seul : l’adresse ne sert qu’aux essais du développeur (`SCREENBOX_DB_URL`).

- Adresse : https://screenbox-db.vercel.app (l'administration est à la racine)
- Vite + Preact pour l'administration, une seule fonction Vercel (`api/index.ts`, Francfort) pour l'API
- Neon : Postgres pour les fiches, bucket privé `medias` pour les fichiers

## Installation

Node 22 ou plus récent.

```powershell
npm install
npm run secrets      # crée .env.local : mot de passe, jeton, clé de session (jamais affichés)
npm run migrer       # applique migrations/*.sql
npm run systemes     # charge les consoles depuis les JSON de ScreenBox
npm run societes     # importe le catalogue des compagnies et complète les fiches déjà en base
                     # logos du catalogue : -- --logos-catalogue ; sans logos : -- --sans-logos
                     # rythme lent + reprise : -- --sans-logos --prudent --catalogue
npm run societes:roles  # relie les fiches déjà en base et télécharge leurs logos
npm run compagnies      # liste + fiches + tous les médias + rôles (~0,4 s ; -- --prudent si 403)
                     # raccourci : compagnies.bat
npm run jeux-roms -- --plateforme 9
                     # catalogue complet d’une plateforme : jeux, empreintes ROM, wheel / sstitle / ss / box-2D / vidéo
                     # raccourci : gamesRoms.bat   (--locaux, --sans-medias, --prudent)
npm run lanceurs     # noms Recalbox / RetroPie / LaunchBox / Hyperspin / TheGamesDB
npm run genres       # médias des 157 genres : pictos, logos PNG et SVG, fonds d'écran
                     # sans médias : -- --sans-medias ; relire la liste en ligne : -- --source ; -- --prudent
npm test
npm run demo         # administration locale avec des jeux inventés : http://localhost:5291
```

Mot de passe (`ADMIN_PASSWORD`) et jeton (`ADMIN_API_TOKEN`) sont dans `.env.local`, ignoré par git. Les imports `societes`, `compagnies`, `lanceurs`, `genres` et `jeux-roms` lisent aussi `SOURCE_CATALOGUE` (adresse du catalogue externe), qui ne s'écrit que là.

### Mise en ligne

```powershell
npm run variables          # copie les variables utiles vers Vercel, par l'entrée standard
vercel deploy --prod
npm run essai              # essai complet en ligne avec un jeu inventé, puis nettoyage
npm run essai:navigateur   # la même chose dans Chrome
```

Une migration appliquée ne se modifie plus : on en ajoute une autre.

### Android

L'administration s'installe depuis Chrome (« Ajouter à l'écran d'accueil »). Il existe aussi un APK, sans aucun secret :

```powershell
cd android
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-21.0.12.101-hotspot'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleDebug     # produit android\ScreenBoxDB.apk
```

## API de lecture

Sans compte, CORS ouvert.

| Adresse | Paramètres |
| --- | --- |
| `/api2/jeuRecherche.php` | `recherche`, `systeme` (facultatif) ; 30 jeux au plus |
| `/api2/jeuInfos.php` | `gameid`, ou `systeme` + `romnom`, ou `crc` / `md5` / `sha1` ; `romtaille` facultatif |
| `/api2/systemesListe.php` | |
| `/api2/fabricantsListe.php` | fabricants et nombre de systèmes |
| `/api2/developpeursListe.php` | développeurs et nombre de jeux |
| `/api2/editeursListe.php` | éditeurs et nombre de jeux |
| `/api2/fabricantInfos.php` | `id` ; fiche, systèmes et jeux |
| `/api2/developpeurInfos.php` | `id` ; fiche, jeux et systèmes |
| `/api2/editeurInfos.php` | `id` ; fiche, jeux et systèmes |
| `/api2/genresListe.php` | genres : noms en 6 langues, parent, médias, jeux dans la base et jeux recensés |
| `/api2/genreInfos.php` | `id` ; genre, parent, sous-genres, systèmes et jeux |
| `/api2/mediaSociete.php` | `media` (logo de société) |
| `/api2/mediaSysteme.php` | `media` (média de système ; SVG et AI : session premium ou admin) |
| `/api2/mediaGenre.php` | `media` (picto, logo ou fond de genre ; SVG : session premium ou admin) |
| `/api2/mediaJeu.php` | `media` |
| `/api2/ssinfraInfos.php` | état, consommation du mois, plafonds |
| `/api2/export` | `format=json` ou `csv`, `curseur`, `limite` (500, 1000 au plus) |
| `/api2/manifest` | `curseur`, `limite` (1000, 2000 au plus) |

`systeme` accepte l'identifiant ScreenBox (`super-nintendo`) ou un nom de dossier connu (`snes`). Pour la suite d'un export, reprendre `response.suivant` (ou l'en-tête `X-Curseur-Suivant` en CSV) dans `curseur`, jusqu'à ce qu'il soit vide.

Erreurs : `{"header":{"APIversion":"2.0","success":"false","error":"message"},"code":"SBDB-…"}`

| Statut | Code | Sens |
| --- | --- | --- |
| 400, 405, 413 | `SBDB-DEMANDE` | demande mal formée ou trop grosse |
| 401, 403 | `SBDB-ACCES` | connexion ou jeton refusé |
| 403 | `SBDB-CSRF` | demande venue d'un autre site |
| 404 | `SBDB-INCONNU` | rien trouvé |
| 409 | `SBDB-CONFLIT` | fichier de jeu déjà rattaché à une autre fiche |
| 429 | `SBDB-LIMITE` | plafond du mois ou de place atteint |
| 429 | `SBDB-RYTHME` | trop de demandes ; suivre `Retry-After` |
| 429 | `SBDB-ESSAIS` | trop d'essais de connexion |
| 503 | `SBDB-REPOS` | base injoignable ; suivre `Retry-After` |
| 503 | `SBDB-MIGRATION` | base en retard sur le code : `npm run migrer` |

### Pare-feu de Vercel

Après trop de demandes rapprochées, Vercel peut bloquer pour un temps une adresse IP : **403, corps HTML, en-tête `x-vercel-mitigated: challenge`**. Ce n'est pas une réponse de cette API, et un programme ne peut pas passer ce contrôle. Le contournement officiel n'existe pas dans le plan gratuit. Le client doit traiter ce cas comme une pause (arrêter la série, réessayer plus tard), espacer ses demandes et garder les réponses en cache.

## Envoyer une fiche validée

En-têtes des étapes 1 et 3 : `Authorization: Bearer <ADMIN_API_TOKEN>` et `Content-Type: application/json`. Ce jeton ne permet rien d'autre que cet envoi.

**1.** `POST /api/admin/valider`

```json
{
  "systeme": "super-nintendo", "romnom": "Jeu (Europe).sfc", "taille": 524288, "crc": "0badf00d",
  "titre": "Jeu", "region": "Europe", "annee": 1994, "joueurs": "1-2", "developpeur": "", "editeur": "",
  "genre": "Plateforme", "note": 15.5, "source": "ScreenBox", "textes": { "fr": "…", "en": "…" },
  "medias": [{ "type": "box-2D", "region": "Europe", "sha1": "<40 hexa>", "format": "png", "taille": 123456 }]
}
```

`systeme`, `romnom` et `titre` sont obligatoires. Réponse : `{"ok":true,"jeu":12,"cree":true,"change":true,"medias":[…]}`. Chaque média est `"etat":"present"` (rien à faire) ou `"etat":"a_envoyer"` avec `url`, `methode` et `entetes`.

**2.** Pour chaque média à envoyer : `PUT` du fichier brut vers `url`, avec exactement les `entetes` reçus et sans le jeton. L'adresse vaut 30 minutes. Le stockage refuse un contenu, une taille ou un type différent.

**3.** `POST /api/admin/valider/fin` avec `{"jeu":12,"medias":["<sha1>"]}`. Réponse : `{"ok":true,"jeu":12,"medias":[{"id":5,"sha1":"…","type":"box-2D","region":"eu","etat":"present"}]}`. `ok` vaut `false` si un média est `manquant` ou `refuse`.

Renvoyer la même fiche ne change rien.

Types : `box-2D`, `box-3D`, `box-2D-back`, `box-2D-side`, `wheel`, `wheel-hd`, `ss`, `sstitle`, `screenmarquee`, `support-2D`, `fanart`, `bezel` (png, jpg, webp, gif, 9 Mo au plus), `video-normalized` (mp4, webm, 60 Mo), `manuel` (pdf, 60 Mo). 40 médias au plus par envoi.

## Quotas

Tout s'arrête à 80 % des limites gratuites (`PLAFOND_PART`) :

| | Plafond | Gratuit |
| --- | --- | --- |
| Données sorties de Neon, par mois | 4 Go | 5 Go |
| Demandes, par mois | 800 000 | 1 000 000 |
| Calcul Neon, par mois | 80 h | 100 h |
| Taille de la base | 800 Mo | 1 Go |
| Médias stockés | 4 Go | 5 Go |

S'y ajoutent 300 demandes par minute et par adresse IP.

- Les demandes et les octets sont comptés par la fonction ; ce que sert le CDN ne coûte rien à Neon et n'est pas compté.
- Le calcul est une estimation. Elle suppose un calcul Neon réglé à 0,25 CU au plus : ne pas relever ce réglage.
- Le CDN ne garde pas les fichiers de plus de 10 Mo : chaque lecture d'une grosse vidéo sort de Neon.
- La limite par IP est tenue par chaque instance de la fonction, donc approximative.
- Le transfert Vercel (100 Go par mois) n'est pas suivi ici.

## Sauvegarde

```powershell
npm run sauvegarder -- D:\Sauvegardes\screenbox-db   # reprend là où elle s'était arrêtée
npm run restaurer -- D:\Sauvegardes\screenbox-db     # fiches et médias
```

« Tout télécharger » dans l'administration donne le même dossier (Chrome sous Windows) ou des archives ZIP, à décompresser avant de restaurer. Le journal permet aussi d'annuler un changement ; il garde 180 jours. Un média supprimé reste récupérable 30 jours, sauf si la corbeille est vidée.
