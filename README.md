# Wassè, le site

Le site public de Wassè (https://bill11715.github.io/wasse/), servi gratuitement par GitHub Pages :

- les pages exigées par Google Play et l’App Store : confidentialité, conditions, aide et contact, suppression du compte, crédits ;
- le tableau de bord du porteur (`tableau-de-bord/`), protégé par la clé du tableau ;
- le robot de disponibilité (`.github/workflows/disponibilite.yml`) : il vérifie le serveur toutes les 15 minutes et écrit le résultat dans `disponibilite.csv`.

Ce dépôt est construit par `site/construire.py` du dépôt de l’app : ne pas modifier les pages ici à la main.
Aucune donnée n’est dans ce dépôt : les chiffres du tableau viennent du serveur, seulement avec la clé.

Pour regarder le tableau de bord en local avec des chiffres inventés (sans serveur ni clé) : `python site/apercu_tableau.py`, puis http://localhost:8765/tableau-de-bord/ (les données factices sont dans `site/tableau-factice.js`, jamais publié).
