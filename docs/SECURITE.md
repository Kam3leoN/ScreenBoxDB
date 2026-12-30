# Sécurité — ScreenBox DB

Objectif : aucune faille. Toute entrée est non fiable.

## Surfaces

| Surface | Contrôle |
| --- | --- |
| Query / JSON | Zod, bornes, listes fermées |
| SQL | Paramètres `$1`… ; noms de tables issus d’un `as const` |
| HTML admin | Preact échappe le texte ; icônes SVG locales uniquement |
| Cookie | `__Host-sbdb`, `HttpOnly`, `Secure`, `SameSite=Strict`, HMAC |
| CSRF | Origine = hôte, jeton `X-CSRF` lié à la session |
| Jeton ScreenBox | Comparaison à temps constant ; droits `valider` seulement |
| Mots de passe | scrypt ; 5 essais / 15 min ; empreinte d’IP, jamais l’IP |
| Inscription | `POST /inscription` : origine, 10 / min / IP, rôle forcé `membre`, e-mail exigé |
| Liste noire | E-mail, pseudo, empreinte d’IP, combo et paires ; refus générique à l’inscription et à la connexion ; IP jamais renvoyée |
| Avatar | Types magiques PNG / JPEG / WebP, 1 Mo, SHA-1 ; session exigée pour `GET /avatar/:id` |
| Médias | Types magiques, taille, SHA-1 signé. SVG refusé sur les jeux. SVG système : admin / premium, sans script |
| CSV | Préfixe `'` si formule tableur |
| Quotas | 80 % des plafonds ; 300 req/min/IP (approximatif) |
| En-têtes | CSP, nosniff, HSTS, `frame-ancestors 'none'` |
| Scrape | Hôtes autorisés seulement ; pas de redirection hors liste ; secrets hors journaux |

## Secrets

`.env.local` est ignoré par Git. Ne jamais coller `DATABASE_URL`, clés S3, `ADMIN_PASSWORD`, `ADMIN_API_TOKEN`, `SESSION_SECRET`, ni les identifiants de scrape dans un fichier versionné, un skill, un journal ou une réponse.

## Scrape des compagnies

- Script local (`npm run societes`), pas la fonction Vercel.
- User-Agent identifié, rythme borné. `--prudent` : 2,5 s, reprise, arrêt sur 403.
- HTML parsé en texte : on n’évalue rien.
- Logos : PNG / JPEG / WebP / GIF seulement, taille bornée, SHA-1 recalculé. SVG refusé.

## Journalisation

En 500 : chemin, code, nom d’erreur. Jamais le corps, la requête SQL, ni un secret.
