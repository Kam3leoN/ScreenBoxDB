# ADR 0002 — Migrations immuables

- Fichiers `migrations/NNN_nom.sql`, appliqués une fois, empreinte SHA-256 dans `migrations`.
- Un fichier déjà appliqué ne se modifie plus : on ajoute `NNN+1`.
- `npm run migrer` utilise la connexion directe (pas le pooler) et un verrou de table.

Réviser cet ADR seulement avec validation humaine.
