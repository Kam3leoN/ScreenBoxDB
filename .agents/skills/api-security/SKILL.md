---
name: api-security
description: Keep ScreenBox DB HTTP handlers, SQL, sessions, and media safe. Use when adding or changing an API route, admin form, or query.
---

# Sécurité API

1. Parser l’entrée avec Zod (`serveur/modeles.ts`). Rejeter le surplus utile (tailles, regex).
2. SQL : `bd.q('… $1 …', [valeur])`. Identifiant numérique : `/^\d{1,9}$/`.
3. Genre de société : `'fabricants' | 'developpeurs' | 'editeurs'` uniquement.
4. Admin : `identifier` + CSRF + origine pour toute écriture de session.
5. Réponse d’erreur : message métier + `SBDB-*`. Pas de stack, pas de SQL.
6. Média : `reconnaitre()` sur les premiers octets. Refuser SVG.
7. Ajouter un test 401, un test d’injection, un test de borne.

Voir `docs/SECURITE.md`.
