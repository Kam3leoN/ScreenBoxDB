---
name: db-migrations
description: Write and apply ScreenBox DB SQL migrations safely. Use when changing tables, functions, indexes, or journal/undo behavior.
---

# Migrations ScreenBox DB

## Règles

1. Lire `migrations/` et `docs/SCHEMA.md`. Le prochain numéro est `max+1`, trois chiffres.
2. Ne jamais modifier un fichier déjà listé dans la table `migrations`.
3. `npm run migrer` touche la base de `.env.local` : validation humaine si c’est la production.
4. Les tests appliquent tous les `migrations/*.sql` via PGlite (`tests/outils.ts`).
5. Toute écriture de fiche passe par les fonctions SQL existantes ou une fonction nouvelle dans la migration.
6. `annuler` doit rester capable de restaurer jeux, systèmes **et** sociétés.

## Contrôle

- `npm test` après la migration.
- Vérifier `on delete` : un système efface ses jeux ; une société détachée laisse le nom texte.
