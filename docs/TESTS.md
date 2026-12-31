# Tests — ScreenBox DB

Node 22 ou plus récent. Les tests n’utilisent pas la base en ligne : PGlite + bucket mémoire (`tests/outils.ts`).

## Commandes

```powershell
npm install
npm run typecheck
npm test
npm run build
```

| Commande | Rôle |
| --- | --- |
| `npm test` | Vitest : `tests/**/*.test.ts` (lecture, admin, sociétés, parseur HTML, jeux / ROM, progression console, garde, genres, migrations retouchées, neutralité du dépôt) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run demo` | Administration locale, jeux inventés, port 5291 |
| `npm run essai` | Essai en ligne avec un jeu inventé, puis nettoyage — humain |
| `npm run essai:navigateur` | Même essai dans Chrome — humain |

## Statuts

`PASS` · `FAIL` · `NOT RUN` · `MANUAL REQUIRED`

Un test non lancé = `NOT RUN`. Un typecheck réussi n’est pas une preuve fonctionnelle.

## Ce qui reste manuel

- Connexion réelle, cookie `__Host-`, CSRF derrière Vercel.
- Pare-feu Vercel (`x-vercel-mitigated`).
- Scrape réel (réseau, quotas, HTML réel), dont `npm run genres` et `gamesRoms.bat`.
- APK Android, ajout à l’écran d’accueil.
