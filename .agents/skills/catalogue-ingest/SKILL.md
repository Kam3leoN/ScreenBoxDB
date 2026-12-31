---
name: catalogue-ingest
description: Enrich ScreenBox DB company records from allowed HTML pages. Use when scraping manufacturers, developers, or publishers already stored in the database.
---

# Ingest compagnies

## Périmètre

- Catalogue `compagnies` : toutes les fiches (`companies.php`, pagination `alpha` / `numpage`).
- Rôles déjà présents (`fabricants`, `developpeurs`, `editeurs`) : les relier au catalogue.
- Données : `ss_id`, nom externe, compteurs (édités, développés, hacks), pays, année, site, notes, logos raster et vectoriels, fonds.
- Jeux et ROM : une plateforme à la fois (`gamesRoms.bat`, identifiant demandé). Catalogue complet. Médias : wheel, sstitle, ss, box-2D, video-normalized. Métadonnées : langues, dates, joueurs, note, genre, éditeur, développeur. Aucun fichier ROM / ISO / BIOS.

## Réseau

- Adresse du catalogue : `SOURCE_CATALOGUE` dans `.env.local`, jamais dans le dépôt. Hôtes : ceux de `creerSource` (`serveur/catalogue-source.ts`) seulement.
- Refuser toute redirection hors de ces hôtes.
- User-Agent `ScreenBoxDB/1.0`. Au moins 1 s entre deux appels.
- Identifiants développeur : variables d’environnement ou fichier local hors Git. Ne jamais les journaliser.

## Correspondance

1. Chercher le nom (`companies.php`, POST `recherchecompagnie`).
2. Retenir l’égalité `normaliser(nom)`.
3. Alias prudents seulement s’ils sont listés dans le script.
4. Catégories ScreenBox sans société réelle (`Ports`, `Arcade`, `Various`…) : ne pas forcer une fiche.

## Logos

Télécharger tous les médias référencés sur la fiche : logos couleur et monochrome (PNG et SVG), photo / fond. Recalculer le SHA-1. Stocker dans `objets` + `medias_societes`. SVG : `svgSur`, réservé aux membres premium à la lecture. Fond réduit (`background-mini`) généré comme pour les genres.

## Commande

```powershell
npm run societes
npm run societes:roles
npm run societes -- --sans-logos
npm run societes -- --logos-catalogue
npm run compagnies
npm run compagnies -- --prudent
compagnies.bat
npm run jeux-roms -- --plateforme 9
gamesRoms.bat
```

Ne pas lancer contre la production sans accord humain.
