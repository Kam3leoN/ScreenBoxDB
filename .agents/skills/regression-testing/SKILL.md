---
name: regression-testing
description: Independent regression checks for ScreenBox DB after a change. Use when verifying tests, API behavior, and missing coverage. Read-only unless asked to add tests.
---

# Non-régression

1. Lister les fichiers changés.
2. Lancer `npm test` et `npm run typecheck` si l’outil est là.
3. Cas limites : 401, 403 CSRF, injection, id invalide, société inconnue, média refusé.
4. Architecture : `web/` n’ouvre pas Postgres ; SQL paramétré.
5. Ce qui exige Vercel, Android ou un scrape réel → `MANUAL REQUIRED`.

`PASS` seulement après exécution.
