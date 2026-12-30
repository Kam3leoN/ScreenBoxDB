# CDC — ScreenBox DB

## Rôle

ScreenBox DB conserve les fiches de jeux validées pour ScreenBox. La lecture est publique, au format api2. L’écriture est réservée à l’administrateur et au jeton d’envoi de ScreenBox.

ScreenBox ne s’y connecte pas tout seul. L’adresse sert aux essais (`SCREENBOX_DB_URL`).

## Exigences

1. Lecture publique : recherche, fiche, listes de systèmes et de sociétés, médias, export paginé.
2. Écriture : session administrateur (cookie `__Host-sbdb`, CSRF, origine) ou jeton limité à `valider` / `valider/fin`.
3. Sociétés : fabricants des systèmes, développeurs et éditeurs des jeux. Chaque fiche porte le nom, les champs saisis, et lorsqu’elles existent les données d’enrichissement (identifiant, nom, compteurs, logos).
4. Une fiche société montre ses systèmes (fabricant) et ses jeux plus les systèmes de ces jeux (développeur, éditeur).
5. Journal : chaque écriture est annulable. Une migration appliquée est immuable.
6. Quotas : arrêt à 80 % des plafonds gratuits Neon / Vercel (`PLAFOND_PART`).
7. Sécurité : aucune faille d’injection, d’accès, de CSRF, de XSS, de SSRF ou de fuite de secret. Voir `docs/SECURITE.md`.

## Hors périmètre

- Héberger des ROM, ISO ou BIOS.
- Devenir un catalogue mondial de jeux ou de ROM.
- Connecter ScreenBox en production sans décision humaine.

## Jalons

| Jalon | Contenu |
| --- | --- |
| J1 | Schéma, API lecture, administration, médias |
| J2 | Sociétés reliées aux systèmes et aux jeux |
| J3 | Enrichissement des sociétés déjà présentes |
| J4 | API sociétés (`*Infos.php`) stable pour un client externe |
