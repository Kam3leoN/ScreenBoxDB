# ScreenBox DB — agents

API api2 + admin Preact + Postgres Neon + bucket privé. Version : `package.json`.

Lire ce fichier. CDC / SCHEMA / API / SECURITE seulement si la tâche le demande. ADR en vigueur jusqu’à révision. Contradiction CDC/ADR/code → signaler.

## Règles

- `serveur/` seul parle à Postgres et au bucket. `web/` → `/api/admin`. `api/index.ts` = porte Vercel.
- Entrée HTTP : Zod (`serveur/modeles.ts`). SQL paramétré. Tables : liste fermée.
- Migration appliquée : ne plus la modifier. Exception vérifiée : commentaires seuls, via `scripts/migrations-retouchees.ts`.
- Secrets : `.env.local` / Vercel. Jamais dans le code, journaux, skills, réponses.
- Pas de ROM / ISO / BIOS. Import = empreintes seulement.
- Catalogue externe : ni son nom ni ses adresses dans le dépôt, l’interface ou la base. Adresse : `SOURCE_CATALOGUE` dans `.env.local`. Garde : `tests/neutralite.test.ts`.
- Ne pas déclarer un test réussi sans l’avoir exécuté.

Tests : `npm test` · `npm run typecheck`. Statuts : `PASS` · `FAIL` · `NOT RUN` · `MANUAL REQUIRED`.

Git : pas d’écrasement, pas de `--force`. Après une mise à jour demandée : commit, `git push origin`, `npx vercel --prod --yes`. Pas de `.git` → le dire.

Humain obligatoire : suppression importante, migration en ligne, scrape massif, ADR, Git destructif.

Un agent principal. Skills à la demande. Pas les six agents pour une tâche simple.

| Besoin | Agent |
| --- | --- |
| Schéma, API | `api-db-engineer` |
| Scrape | `scrape-engineer` |
| Bug | `debug-evals-engineer` |
| Audit | `security-quality-auditor` |
| Non-régression | `qa-regression-guardian` |
| Git | `git-release-engineer` |
