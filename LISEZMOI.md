# Agenda
- `site/` : le site installable (aucune donnée ni clé secrète dedans). `config.js` vide = mode essai dans le navigateur.
- `serveur/sql/` : base et règles de protection, puis la minuterie des rappels.
- `serveur/fonctions/` : `ia` (clé `ANTHROPIC_API_KEY`, `MODELE_IA` et `PLAFOND_DOLLARS` dans les secrets du serveur) et `rappels`. `rappels/moteur.js` est une copie de `site/moteur.js`.
- `npm test` : essais du moteur.
- `site/guides.js` : les étapes toutes prêtes par genre de projet (semaine complète sans IA).
- `avant-refonte` (étiquette git) : la version d'avant.
