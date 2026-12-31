# ADR 0003 — Compagnies

- Trois tables de rôles : `fabricants`, `developpeurs`, `editeurs`. Un même nom réel peut exister dans plusieurs tables.
- Table `compagnies` : catalogue des compagnies (identifiant, nom, compteurs, logos). L’administration l’affiche sous « Compagnies ».
- Le nom saisi sur un système ou un jeu crée ou retrouve la fiche de rôle (`assurer_*`).
- L’enrichissement complète les rôles déjà reliés **et** importe le catalogue des compagnies.
- Jeux et ROM : import plateforme par plateforme, empreintes et médias seulement. Aucun fichier ROM, ISO ou BIOS.
- Les jeux et systèmes listés sur une fiche sont ceux de **cette** base, pas un catalogue mondial.
- Les logos sont recopiés dans le bucket, servis par `/api2/mediaSociete.php`. Pas de SVG.
- L’onglet ROMs liste les empreintes des fichiers déjà rattachés aux fiches. Aucun fichier ROM, ISO ou BIOS n’est hébergé.

Révisé à la demande : importer toutes les compagnies.
