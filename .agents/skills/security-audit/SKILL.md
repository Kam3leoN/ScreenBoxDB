---
name: security-audit
description: Read-only security audit method for ScreenBox DB. Use when reviewing HTTP input, SQL, sessions, media, scrape, or secrets.
---

# Audit sécurité

Lecture seule.

## Méthode

1. Définir le périmètre.
2. Suivre chaque entrée non fiable jusqu’à SQL, HTML, fichier, URL sortante, journal.
3. Chercher : injection, XSS, CSRF, IDOR, SSRF, path traversal, SVG scripté, secret loggé, CORS trop large sur l’admin.
4. Classer. Preuve fichier:ligne.

## Gravité

- **Critique** : exécution, fuite de secret, écriture non autorisée, lecture admin sans session.
- **Élevé** : injection, CSRF, SSRF, contournement de quota trivial.
- **Moyen** : durcissement manquant, message trop verbeux.
- **Faible** : hygiène.

Distinguer **avéré** et **piste**.
