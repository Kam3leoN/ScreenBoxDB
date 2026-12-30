# ADR 0001 — Socle web

- Une fonction Vercel (`api/index.ts`) sert `/api` et `/api2`.
- Postgres Neon pour les fiches ; bucket privé `medias` via l’API S3 Neon.
- Administration : Vite + Preact, hash routing.
- Lecture publique au format api2 pour que le lecteur de ScreenBox fonctionne sans compte.
- Écriture : session admin ou jeton limité.

Réviser cet ADR seulement avec validation humaine.
