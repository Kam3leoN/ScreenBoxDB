---
name: debug-root-cause
description: Structured root-cause debugging for ScreenBox DB test failures, API errors, and admin bugs. Use when diagnosing before applying a fix.
---

# Debug — cause racine

1. Faits : message, code `SBDB-*`, fichier, commande.
2. Reproduction : `npm test` ou scénario minimal de `docs/TESTS.md`.
3. Hypothèses : 2–3, falsifiables.
4. Cause : une phrase + preuve. Pas de correctif tant que la cause n’est pas étayée.
5. Correctif minimal, puis test ciblé.

Pistes : migration non appliquée en test (PGlite recharge tout), Zod trop strict, table hors liste, cookie/CSRF, quota 429.
