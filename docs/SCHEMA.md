# Schéma — ScreenBox DB

Source : `migrations/*.sql`. Une migration appliquée ne se modifie plus.

## Tables principales

| Table | Rôle |
| --- | --- |
| `systemes` | Consoles ScreenBox (`id` texte) |
| `jeux` | Fiches ; `developpeur_id`, `editeur_id` |
| `sorties`, `textes`, `roms`, `medias` | Détail d’une fiche |
| `objets` | Fichier du bucket, nommé par SHA-1 |
| `fabricants` | Compagnies des systèmes |
| `developpeurs` | Compagnies de développement |
| `editeurs` | Compagnies d’édition |
| `compagnies` | Catalogue des compagnies (nom, compteurs, logos) |
| `medias_societes` | Logos d’une compagnie, fichier dans `objets` |
| `journal` | Avant / après, annulable |
| `usage`, `essais` | Quotas et anti-force brute |
| `medias_systemes` | Médias d’un système (logo, wheel, bezel, boîte…) |
| `membres` | Comptes : admin, premium, membre ; e-mail, bio, avatar, présence, empreinte d’IP |
| `amities` | Demandes et liens d’amitié entre membres |
| `listes_membre` | Favoris et souhaits de jeux d’un membre |
| `liste_noire` | Blocages e-mail, pseudo, empreinte d’IP, combo et paires |
| `migrations` | Nom + SHA-256 du fichier appliqué |

## Compagnies

Les tables de rôles (`fabricants`, `developpeurs`, `editeurs`) et le catalogue `compagnies` partagent : `nom`, `nom_norm` (unique), `pays`, `annee`, `site`, `notes`, `ss_id`, `ss_nom`, `jeux_edites`, `jeux_developpes`, `hacks`, `scrape`. `compagnies` ajoute `logo` et `logo_mono`.

`ss_id` est l’identifiant externe de la compagnie. Il peut être vide. Le même `ss_id` peut exister chez un fabricant et un éditeur : ce sont deux fiches.

`normaliser()` : minuscules, sans accent, hors lettres et chiffres → espace.

## Fonctions

- `fiche(id)` / `fiche_systeme(id)` / `fiche_societe(genre, id)` / `fiche_compagnie(id)` : JSON stable pour l’API et le journal.
- `poser(fiche)` : seul chemin d’écriture d’un jeu.
- `assurer_fabricant` / `assurer_developpeur` / `assurer_editeur` : crée ou retrouve par `nom_norm`.
- `annuler(ids, lot, auteur)` : remet l’état d’avant, y compris les sociétés.

## Orphelins

Un objet sans média de jeu, média de société, média de système ni avatar de membre passe en corbeille (`orphelin`). Purge après 30 jours, ou tout de suite si l’admin vide la corbeille.

La migration `007_profil_listes_noir.sql` n’est pas encore appliquée en production.
