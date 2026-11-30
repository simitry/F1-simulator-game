# Règles du projet

- Communiquer et documenter en français. Nommer les fichiers, classes, fonctions et variables techniques en anglais.
- Avant chaque intervention, inspecter Git et lire AGENTS.md, PROJECT_SPEC.md, ARCHITECTURE.md, ROADMAP.md et PROGRESS.md. Identifier la phase et les critères d’acceptation.
- Développer selon la roadmap. Terminer les critères indispensables ou obtenir une acceptation explicite des limitations avant de passer à la phase suivante. Le démarrage de la phase 1 requiert l’accord de l’utilisateur.
- Couvrir le calendrier F1 2024, avec Monza, Spa-Francorchamps, Silverstone et Jeddah en premier dans le sélecteur. Identifier la saison, la provenance, la licence et les approximations de chaque géométrie.
- Garder le moteur C++ comme unique autorité sur l’état physique, en unités SI et avec un pas fixe. Partager la même géométrie et les mêmes instantanés entre les consommateurs.
- Distinguer les valeurs observées, interpolées, estimées et simulées jusque dans les exports et l’interface. Signaler tout contrôleur de repli et tout résultat manquant. Documenter les équations dans PHYSICS.md dès la phase physique.
- Privilégier des outils gratuits, l’exécution locale et l’hébergement statique. Introduire les dépendances au moment où une fonctionnalité les utilise.
- Garder les changements ciblés et testables. Exécuter les vérifications possibles, consigner les commandes, les résultats observés et les blocages. Mettre à jour PROGRESS.md et ROADMAP.md.
- En fin de tâche, lister modifications, fichiers, commandes, tests, résultats, limitations, bugs connus, lancement et prochaine étape. Utiliser des commits cohérents lorsque possible.
