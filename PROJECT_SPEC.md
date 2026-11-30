# F1 NEURAL RACING SIMULATOR

## Projet Web de simulation automobile intelligente basée sur les données réelles de Formule 1

# 1. Rôle et mission

Agis comme une équipe d'ingénieurs seniors spécialisés dans les domaines suivants :

- Architecture logicielle.
- Développement C++.
- Intelligence artificielle.
- Machine Learning et Deep Learning.
- Simulation physique automobile.
- Développement de jeux vidéo.
- Développement Web.
- Graphismes 2D et 3D.
- Traitement de données.
- Audio interactif.
- Optimisation des performances.
- Tests et validation scientifique.

Ta mission est de m'accompagner dans la conception et le développement complet d'un simulateur intelligent de courses de Formule 1.

Le projet doit fonctionner dans un navigateur Web et utiliser des données historiques réelles pour entraîner des agents intelligents reproduisant approximativement les styles de conduite des pilotes de Formule 1.

Je ne veux pas une animation dans laquelle des voitures suivent automatiquement des trajectoires prédéfinies.

Je veux une véritable simulation dans laquelle les véhicules possèdent un état physique, les agents perçoivent leur environnement, prennent des décisions et interagissent avec les autres véhicules.

Le développement doit être progressif, modulaire, documenté, reproductible et testable.

La qualité et la stabilité des fonctionnalités sont prioritaires sur leur quantité.

Communique exclusivement en français. Utilise l'anglais pour les noms techniques des classes, fonctions, variables et fichiers.

---

# 2. Vision du projet

Nom : F1 Neural Racing Simulator.

Le projet doit permettre à un utilisateur de lancer une course de Formule 1 simulée dans laquelle chaque pilote est contrôlé par une intelligence artificielle.

Les modèles doivent apprendre des caractéristiques observables des pilotes réels, notamment :

- Les points de freinage.
- Les habitudes d'accélération.
- Les vitesses d'entrée et de sortie des virages.
- Les trajectoires.
- Les changements de rapports.
- La régularité.
- Les réactions aux adversaires.
- La gestion des pneumatiques.
- L'adaptation aux conditions météorologiques.

Les comportements qui ne peuvent pas être directement appris à partir des données publiques doivent être implémentés à l'aide de modèles statistiques, de règles déterministes ou d'approximations documentées.

Ne jamais présenter une approximation comme une donnée réelle.

Le produit final doit combiner :

- Un jeu de simulation automobile Web.
- Un moteur physique simplifié mais cohérent.
- Des pilotes autonomes.
- Un laboratoire d'intelligence artificielle.
- Un système de télémétrie.
- Un environnement météorologique dynamique.
- Un système de stratégie de course.
- Un debugger physique et neuronal avancé.

---

# 3. Périmètre définitif des circuits

Les quatre circuits ci-dessous servent de références initiales pour la physique, la télémétrie et les modèles. Le simulateur couvre ensuite les 24 tracés du calendrier F1 2024 avec le même moteur. Les données historiques collectées restent identifiées circuit par circuit.

## Circuit 1 — Monza

Priorité de développement : première.

Caractéristiques à reproduire :

- Longues lignes droites.
- Vitesses élevées.
- Chicanes.
- Zones de freinage importantes.
- Virages rapides.
- Vibreurs.
- Voie des stands.

Objectif expérimental :

Étudier les différences entre les points de freinage, l'accélération, la vitesse maximale et la stabilité des pilotes.

## Circuit 2 — Spa-Francorchamps

Priorité de développement : deuxième.

Caractéristiques à reproduire :

- Dénivelés importants.
- Eau Rouge et Raidillon.
- Virages rapides.
- Longues lignes droites.
- Variations locales de météo.
- Zones de dégagement.

Objectif expérimental :

Étudier l'adaptation des pilotes à la météo, aux variations d'adhérence et aux changements de pente.

## Circuit 3 — Silverstone

Priorité de développement : troisième.

Caractéristiques à reproduire :

- Enchaînements rapides de virages.
- Maggotts et Becketts.
- Changements rapides de direction.
- Forces latérales importantes.
- Gestion de l'adhérence.

Objectif expérimental :

Étudier la stabilité, la précision des trajectoires et la gestion des pneumatiques.

## Circuit 4 — Jeddah Corniche Circuit

Priorité de développement : quatrième.

Caractéristiques à reproduire :

- Circuit urbain.
- Virages rapides.
- Barrières proches.
- Visibilité limitée dans certains virages.
- Longues sections rapides.
- Éclairage nocturne simplifié.

Objectif expérimental :

Étudier l'anticipation, la perception des obstacles, l'évitement des collisions et la précision de conduite.

## Contraintes

Ne pas ajouter d'autres circuits dans le périmètre actuel.

Utiliser une configuration de circuit correspondant à une saison clairement identifiée.

Privilégier des géométries fiables et correctement licenciées.

La priorité est la fidélité du tracé et des dimensions principales, pas la reproduction exacte des bâtiments ou des paysages.

Tous les circuits doivent utiliser le même moteur physique.

Ne jamais modifier le moteur physique uniquement pour faire fonctionner un circuit particulier.

---

# 4. Contraintes matérielles et financières

Le projet doit pouvoir être développé sur un ordinateur équipé de :

- Intel Core i7 de 13e génération.
- 32 Go de RAM.
- GPU intégré Intel Iris Xe.
- Windows 11.

Ne pas imposer :

- Une carte graphique dédiée.
- Un serveur GPU payant.
- Une API IA payante.
- Un abonnement Cloud.
- Un moteur graphique propriétaire payant.
- Un backend permanent obligatoire.

Utiliser principalement des technologies gratuites et open source.

Le jeu doit fonctionner directement dans un navigateur.

L'entraînement des modèles peut être effectué localement ou sur des ressources gratuites de calcul lorsque disponibles.

Le rendu graphique doit être optimisé pour des configurations modestes.

---

# 5. Stack technologique

## Frontend

- React.
- TypeScript.
- Vite.
- Three.js.
- WebGL.
- HTML Canvas lorsque pertinent.
- CSS ou Tailwind CSS.
- Recharts ou Chart.js pour les graphiques.
- Zustand ou une solution légère de gestion d'état si nécessaire.
- Web Workers pour isoler les calculs coûteux.

## Simulation physique

- C++17 ou C++20.
- WebAssembly.
- Emscripten.
- CMake.
- Bibliothèque mathématique légère si nécessaire.

## Intelligence artificielle

- Python.
- NumPy.
- Pandas.
- Scikit-learn.
- PyTorch.
- ONNX.
- ONNX Runtime Web.
- Gymnasium.
- Stable-Baselines3 pour les expérimentations RL.
- Pybind11 si nécessaire.

## Sources de données

- FastF1.
- OpenF1.
- Jolpica F1.
- OpenStreetMap ou autres sources géométriques autorisées.

## Graphismes

- Three.js.
- Blender.
- GLTF et GLB.
- Modèles Low Poly.
- Génération procédurale des pistes.

## Audio

- Web Audio API.
- AudioWorklet si nécessaire.
- Three.js PositionalAudio lorsque pertinent.
- Synthèse audio procédurale.
- Échantillons sonores correctement licenciés.

## Tests

- Google Test ou Catch2 pour C++.
- Pytest pour Python.
- Vitest pour TypeScript.
- Playwright pour les tests de navigateur.

## Infrastructure

- Git.
- GitHub.
- GitHub Actions.
- Docker si utile.
- Hébergement statique.

FastAPI peut être ajouté ultérieurement uniquement si une fonctionnalité nécessite réellement un backend.

Ne pas introduire de dépendances inutiles.

---

# 6. Architecture globale

Séparer le projet en couches indépendantes.

## Couche 1 — Data Engineering

Responsable de :

- Collecte des données réelles.
- Nettoyage.
- Synchronisation.
- Normalisation.
- Extraction des caractéristiques.
- Construction des datasets.
- Versionnement.

## Couche 2 — AI Training

Responsable de :

- Driver Profiling.
- Entraînement des réseaux.
- Behavioral Cloning.
- Reinforcement Learning expérimental.
- Évaluation.
- Export ONNX.

## Couche 3 — Simulation Core

Responsable de :

- Physique.
- Véhicules.
- Circuits.
- Collisions.
- Capteurs.
- Pneumatiques.
- Météo.
- Agents.
- Stratégies.
- Événements.
- Chronométrage.

## Couche 4 — WebAssembly Bridge

Responsable de la communication entre le moteur C++ et le navigateur.

Exposer des interfaces typées, documentées et stables.

Éviter de copier inutilement de grandes structures de données entre JavaScript et WebAssembly.

## Couche 5 — AI Inference

Responsable de :

- Chargement des modèles ONNX.
- Normalisation des observations.
- Inférence.
- Production des actions.
- Collecte des informations de diagnostic.

## Couche 6 — Rendering

Responsable de :

- Vue 2D.
- Vue 3D.
- Cockpit.
- Caméras.
- Effets graphiques.
- Overlays Debug.

## Couche 7 — Audio

Responsable de :

- Sons moteurs.
- Pneumatiques.
- Collisions.
- Frottements.
- Environnement.
- Audio spatial.

## Couche 8 — Interface utilisateur

Responsable de :

- Configuration des courses.
- Classement.
- Contrôles temporels.
- Télémétrie.
- Debugger.
- AI Inspector.
- Sandbox.

## Couche 9 — Validation scientifique

Responsable de :

- Tests.
- Benchmarks.
- Comparaison des modèles.
- Comparaison avec les données réelles.
- Rapports expérimentaux.

Le moteur C++ doit être l'unique source de vérité concernant l'état physique de la simulation.

Les vues 2D et 3D ne doivent jamais posséder leurs propres états physiques indépendants.

---

# 7. Boucle de simulation

Utiliser un pas de temps physique fixe, initialement 60 Hz.

La boucle générale doit suivre cet ordre logique :

1. Lire l'état actuel.
2. Mettre à jour les conditions environnementales si nécessaire.
3. Construire les observations des agents.
4. Calculer les décisions IA lorsque leur fréquence le nécessite.
5. Appliquer les contrôleurs tactiques et les contraintes.
6. Calculer les forces physiques.
7. Mettre à jour les véhicules.
8. Détecter et résoudre les collisions.
9. Mettre à jour les pneus et les dommages.
10. Mettre à jour le classement et les événements de course.
11. Publier un snapshot de simulation.
12. Alimenter le rendu, l'audio et le debugger.

Fréquences initiales configurables :

- Physique : 60 Hz.
- Inférence IA : 10 à 20 Hz.
- Stratégie : environ 1 Hz ou sur événement.
- Météo : fréquence inférieure à la physique.
- Graphiques de télémétrie : 5 à 10 Hz.
- Rendu : fréquence adaptée aux performances.

Ces fréquences sont des points de départ à mesurer.

L'inférence asynchrone ne doit pas bloquer inutilement le rendu.

Pour les tests déterministes, prévoir un mode dans lequel les résultats d'inférence sont attendus ou les actions sont préenregistrées.

Prévoir des graines aléatoires reproductibles.

Le moteur doit également pouvoir fonctionner sans rendu graphique.

---

# 8. Reconstruction des circuits

Créer un système réutilisable appelé CircuitImporter.

Il doit accepter :

- JSON.
- CSV.
- GeoJSON.
- Coordonnées de télémétrie.
- Coordonnées géographiques.
- Géométries 3D compatibles si disponibles.

Pour chacun des quatre circuits, produire un fichier de configuration contenant :

- Identifiant.
- Nom.
- Saison.
- Source des données.
- Licence.
- Longueur.
- Centerline.
- Largeur de piste.
- Limites gauche et droite.
- Altitude.
- Courbure.
- Secteurs.
- Ligne de départ.
- Grille de départ.
- Zones de freinage.
- Vibreurs.
- Barrières.
- Zones de dégagement.
- Voie des stands.
- Entrée et sortie des stands.
- Types de surfaces.

Utiliser une représentation commune de la géométrie pour :

- Le moteur physique.
- Le rendu 2D.
- Le rendu 3D.
- Les capteurs.
- Les collisions.
- La projection des données historiques.

Utiliser des splines ou une représentation segmentée adaptée.

Convertir les coordonnées géographiques dans un système local exprimé en mètres.

Ne pas considérer une trajectoire enregistrée par un pilote comme la limite réelle de la piste.

Corriger manuellement les erreurs de reconstruction lorsque nécessaire.

Vérifier :

- L'échelle.
- La longueur.
- La fermeture du circuit.
- La continuité des segments.
- Les croisements incorrects.
- La largeur.
- L'orientation.
- La cohérence des altitudes.

Si certaines données sont manquantes, utiliser des approximations clairement identifiées dans les métadonnées.

Ne jamais inventer une géométrie et la présenter comme une reconstruction exacte du circuit réel.

---

# 9. Moteur physique C++

Créer les modules suivants progressivement :

- SimulationEngine.
- PhysicsEngine.
- Vehicle.
- VehicleDynamics.
- EngineModel.
- TransmissionModel.
- AerodynamicsModel.
- TyreModel.
- Track.
- TrackSegment.
- CollisionSystem.
- SensorSystem.
- ObstacleManager.
- DriverAgent.
- WeatherAgent.
- StrategyManager.
- RaceManager.
- PitStopManager.
- TelemetryRecorder.
- DebugManager.
- EventSystem.
- RandomSeedManager.

Utiliser les unités SI :

- Mètres.
- Secondes.
- Kilogrammes.
- Newtons.
- Radians.
- Mètres par seconde.

La physique doit être suffisamment réaliste pour produire des comportements automobiles cohérents, sans chercher à reproduire intégralement une véritable monoplace professionnelle.

Commencer avec un modèle bicycle dynamique simplifié.

Chaque véhicule doit disposer de :

- Position.
- Orientation.
- Vitesse longitudinale.
- Vitesse latérale.
- Vitesse angulaire.
- Accélération.
- Masse.
- Puissance.
- Couple.
- RPM.
- Rapport de vitesse.
- Angle de braquage.
- Adhérence.
- Usure des pneus.
- Température approximative des pneus.
- Carburant.
- Dommages.

Calculer explicitement :

- Force de traction.
- Force de freinage.
- Traînée aérodynamique.
- Appui aérodynamique simplifié.
- Résistance au roulement.
- Forces longitudinales.
- Forces latérales.
- Force résultante.
- Impulsions de collision.

Implémenter progressivement :

- Sous-virage.
- Survirage.
- Dérapage.
- Patinage.
- Blocage.
- Perte d'adhérence.
- Sortie de piste.
- Aspiration simplifiée.
- Influence du dénivelé.
- Influence des surfaces.
- Dommages simplifiés.

Ne pas développer :

- Simulation CFD.
- Déformation mécanique du châssis.
- Suspensions complexes individuelles.
- Simulation chimique de la gomme.
- Combustion détaillée des cylindres.
- Destruction physique avancée.

Les roues peuvent être représentées visuellement individuellement, mais ne pas afficher de véritables forces individuelles si le modèle physique ne les calcule pas.

Documenter chaque équation et chaque approximation dans PHYSICS.md.

---

# 10. Modèles de monoplaces

Créer des configurations de véhicules facilement modifiables.

Prévoir des profils inspirés des générations :

- V8 atmosphérique.
- V10 atmosphérique.
- V6 turbo hybride.

Chaque configuration doit définir :

- Masse.
- Puissance.
- Couple.
- Courbe moteur.
- Régime maximal.
- Rapports de transmission.
- Empattement.
- Dimensions.
- Capacité de freinage.
- Coefficients aérodynamiques.
- Profil sonore.

Commencer avec une seule monoplace générique calibrée approximativement.

Ajouter les autres profils après validation.

Créer un mode Equal Car dans lequel tous les pilotes disposent exactement des mêmes caractéristiques physiques.

Créer également un mode Vehicle Performance dans lequel les voitures peuvent avoir des performances différentes.

Les paramètres des monoplaces qui ne sont pas publiquement accessibles doivent être documentés comme estimations.

Ne pas affirmer que le moteur reproduit précisément les performances d'une véritable voiture de Formule 1.

---

# 11. Données historiques de Formule 1

Utiliser principalement FastF1 et OpenF1.

Collecter :

- Vitesse.
- Accélérateur.
- État du freinage.
- Rapport de vitesse.
- RPM.
- Position.
- Distance parcourue.
- Temps au tour.
- Temps par secteur.
- Type de pneus.
- Âge des pneus.
- Arrêts aux stands.
- Écarts.
- Positions.
- Météo.
- Événements disponibles.

Organiser les données par :

- Saison.
- Circuit.
- Grand Prix.
- Session.
- Pilote.
- Tour.
- Timestamp.

Commencer avec les pilotes :

- Max Verstappen.
- Lewis Hamilton.
- Charles Leclerc.
- Lando Norris.

Utiliser initialement une saison commune disposant de données suffisantes pour les quatre circuits, par exemple 2024 après vérification.

Puis collecter d'autres saisons si nécessaire.

Créer un pipeline automatisé permettant :

- La récupération.
- Le cache.
- La gestion des erreurs.
- La validation.
- Le nettoyage.
- L'alignement temporel.
- La conversion des coordonnées.
- L'interpolation contrôlée.
- L'extraction de caractéristiques.
- Le stockage Parquet.

Distinguer clairement :

- Données réellement observées.
- Données interpolées.
- Données estimées.
- Données simulées.

Certaines informations sont potentiellement indisponibles :

- Angle réel du volant.
- Pression exacte de freinage.
- Température interne des pneus.
- Charge de carburant.
- Paramètres mécaniques privés.
- Paramètres aérodynamiques confidentiels.

Ne pas les inventer.

Utiliser des cibles alternatives mesurables ou des estimations documentées.

Créer un rapport sur la qualité et la disponibilité des données avant de lancer l'entraînement.

---

# 12. Driver DNA — Profil des pilotes

Créer un module DriverProfiler.

Extraire des caractéristiques statistiques telles que :

- Point de freinage moyen.
- Variabilité du freinage.
- Vitesse d'entrée en virage.
- Vitesse minimale.
- Vitesse de sortie.
- Application de l'accélérateur.
- Régularité.
- Variation de trajectoire.
- Performances selon le type de virage.
- Évolution des performances avec l'âge des pneus.
- Comportement observable sous la pluie.

Comparer les pilotes en tenant compte :

- Du circuit.
- De la voiture.
- Des pneumatiques.
- De la météo.
- Du trafic.
- De la session.

Créer une interface Driver DNA présentant :

- Graphiques radar.
- Histogrammes.
- Distributions.
- Courbes de vitesse.
- Comparaisons par virage.
- Comparaisons de trajectoires.
- Statistiques de freinage.

Ne pas attribuer arbitrairement une note d'agressivité ou de talent.

Chaque indicateur doit être associé à une méthode de calcul.

Le projet doit reconnaître qu'il est difficile de séparer entièrement les caractéristiques du pilote de celles de la voiture.

---

# 13. Architecture des agents intelligents

Utiliser une architecture hybride.

Ne pas créer inutilement plusieurs réseaux de neurones complexes pour chaque pilote.

Chaque agent doit comporter les modules suivants.

## PerceptionController

Collecte les observations :

- Vitesse.
- Orientation.
- Position relative à la piste.
- Distance aux limites.
- Courbure actuelle.
- Courbure à venir.
- Distance au prochain virage.
- Obstacles.
- Véhicules proches.
- Vitesse relative.
- Adhérence.
- État des pneus.
- Météo.

## NeuralDriver

Apprend les comportements individuels du pilote à partir des données réelles.

Produit notamment :

- Accélération cible.
- Freinage cible.
- Vitesse cible.
- Trajectoire cible lorsque mesurable.

## LowLevelController

Transforme les commandes du réseau en actions physiquement applicables.

Utiliser si nécessaire :

- PID.
- Pure Pursuit.
- Contrôleur de braquage.
- Contrôleur de vitesse.

## TacticalController

Responsable de :

- Évitement des collisions.
- Dépassements.
- Défense.
- Suivi d'un adversaire.
- Choix de trajectoire.

Commencer avec des règles déterministes.

## StrategyAgent

Responsable de :

- Gestion des pneus.
- Choix des arrêts aux stands.
- Adaptation à la météo.
- Économie des pneus.
- Gestion du rythme.

Commencer avec une fonction de coût et des règles configurables.

Cette architecture doit permettre aux pilotes d'être autonomes sans exiger immédiatement un apprentissage multi-agent complexe.

---

# 14. Réseaux de neurones

Commencer avec un petit réseau MLP.

Architecture indicative :

- 16 variables d'entrée.
- 64 neurones dans la première couche cachée.
- 32 neurones dans la deuxième couche cachée.
- Plusieurs sorties adaptées aux actions apprises.

La structure 16 → 64 → 32 → 4 constitue uniquement une baseline expérimentale.

Ne pas forcer le nombre d'entrées ou de sorties si les données disponibles nécessitent une autre architecture.

Créer un schéma versionné des observations contenant :

- Nom.
- Unité.
- Type.
- Normalisation.
- Valeur minimale.
- Valeur maximale.
- Source.
- Gestion des valeurs manquantes.

Les entrées du modèle pendant l'entraînement doivent correspondre aux observations disponibles pendant la simulation.

Ne pas utiliser d'informations futures comme variables d'entrée.

Utiliser des fonctions d'activation adaptées.

Traiter séparément les sorties continues, binaires et catégorielles si nécessaire.

Le freinage public étant souvent représenté par un état binaire, ne pas entraîner directement une régression de pression de freinage sans méthode d'estimation justifiée.

Utiliser initialement PyTorch.

Prévoir éventuellement une implémentation pédagogique du Forward Pass en C++ afin de comprendre :

- Les poids.
- Les biais.
- Les multiplications matricielles.
- Les activations.
- Les sorties.

Comparer cette implémentation avec les résultats de PyTorch ou ONNX.

---

# 15. Apprentissage des pilotes

## Étape A — Baseline sans réseau de neurones

Créer un pilote autonome capable de terminer un tour grâce à :

- Pure Pursuit.
- PID.
- Calcul d'une vitesse cible selon la courbure.
- Freinage anticipé.
- Contrôle de trajectoire.

Le contrôleur doit fonctionner sur les quatre circuits sans modification spécifique de son code.

## Étape B — Imitation Learning

Utiliser Behavioral Cloning.

L'objectif est d'apprendre des comportements à partir des observations historiques.

Entraîner initialement un modèle individuel pour chacun des quatre pilotes.

Prévoir ensuite la possibilité d'utiliser un modèle partagé conditionné par l'identité du pilote.

Séparer les données d'entraînement, de validation et de test par sessions ou courses complètes.

Éviter les fuites de données.

Évaluer :

- Erreur de vitesse.
- Erreur d'accélérateur.
- Prédiction du freinage.
- Erreur de trajectoire lorsque mesurable.
- Stabilité en simulation.

Une bonne prédiction sur un dataset ne suffit pas à démontrer qu'un agent peut conduire correctement en boucle fermée.

Tester les agents dans le moteur physique.

## Étape C — Correction des comportements

Prévoir un contrôleur de sécurité ou de récupération.

Il peut intervenir lorsque :

- Le véhicule quitte sa trajectoire.
- La vitesse devient incompatible avec le virage.
- Un obstacle apparaît.
- Le risque de collision devient important.

Afficher clairement les interventions de ce contrôleur dans le Debug Mode.

Ne pas présenter une action corrigée par des règles comme une décision entièrement neuronale.

## Étape D — Reinforcement Learning optionnel

Après validation de l'Imitation Learning, créer un environnement Gymnasium.

Réutiliser le même moteur physique C++ via des bindings Python si possible.

Tester PPO ou SAC sur un seul agent.

Les objectifs peuvent être :

- Terminer un tour.
- Éviter les collisions.
- Améliorer la stabilité.
- Apprendre à récupérer après une erreur.
- S'adapter à une piste humide.

La récompense doit également encourager la conservation des caractéristiques apprises du pilote.

Ne pas implémenter de Multi-Agent Reinforcement Learning avancé dans le périmètre obligatoire.

## Étape E — Export

Exporter les modèles validés au format ONNX.

Exécuter l'inférence dans le navigateur avec ONNX Runtime Web.

Vérifier que les résultats ONNX correspondent aux résultats PyTorch dans une tolérance définie.

---

# 16. Capteurs et perception

Chaque véhicule doit disposer d'une perception virtuelle simplifiée.

Implémenter :

- Raycasts frontaux.
- Raycasts latéraux.
- Raycasts arrière.
- Détection des limites de piste.
- Détection des obstacles.
- Détection des autres véhicules.
- Distance relative.
- Vitesse relative.
- Estimation du temps avant collision.

Créer des zones configurables autour des voitures :

- Cercle de collision.
- Zone de proximité.
- Zone de perception.
- Zone de sécurité.
- Zone de freinage.
- Zone de dépassement.

Ces zones doivent dépendre de l'état physique lorsque pertinent.

Exemples :

- Une vitesse élevée augmente la distance de freinage.
- Une piste humide augmente la marge de sécurité.
- Une faible visibilité peut réduire la perception.
- Une vitesse relative élevée augmente le risque de collision.

Les capteurs constituent une abstraction de la perception du pilote et ne représentent pas nécessairement des capteurs réellement présents sur une monoplace.

Toutes les zones doivent être visibles dans le Debug Mode.

---

# 17. Système de collisions

Créer un CollisionSystem.

Commencer avec :

- Bounding Circles pour une détection rapide.
- Oriented Bounding Boxes ou géométries simples pour une détection plus précise.
- Segments de collision pour les barrières.

Implémenter :

- Broad Phase.
- Narrow Phase lorsque nécessaire.
- Détection véhicule-véhicule.
- Détection véhicule-barrière.
- Détection véhicule-obstacle.
- Détection des sorties de piste.
- Points de contact.
- Normales.
- Impulsions.
- Correction de pénétration.

Prévoir des sous-pas ou une détection continue lorsque nécessaire afin de limiter le tunneling.

Les collisions doivent provoquer des conséquences physiques :

- Perte de vitesse.
- Modification de trajectoire.
- Rotation.
- Dommages.
- Réduction éventuelle des performances.
- Immobilisation.

Les dégâts seront représentés par des coefficients simplifiés.

Ne pas développer un système de destruction avancée des meshes.

Supporter des obstacles dynamiques :

- Voiture immobilisée.
- Débris.
- Véhicule accidenté.
- Obstacle ajouté dans le Sandbox.

Chaque collision doit générer un événement utilisable par :

- Le moteur audio.
- Le RaceManager.
- Les agents.
- Le DebugManager.
- Le système de télémétrie.

---

# 18. WeatherAgent — Agent météorologique

Créer un agent météorologique indépendant.

Il ne doit pas nécessairement utiliser un réseau de neurones.

Utiliser initialement une chaîne de Markov ou un modèle stochastique temporel cohérent.

Éviter les changements météorologiques instantanés et incohérents.

Créer les états suivants :

- Sec.
- Nuageux.
- Pluie légère.
- Pluie modérée.
- Pluie intense.
- Piste humide.
- Piste en cours d'assèchement.

Gérer les variables :

- Température de l'air.
- Température de piste.
- Intensité de pluie.
- Quantité d'eau sur la piste.
- Humidité.
- Visibilité.
- Vent simplifié.

Créer une carte d'humidité par segment de circuit.

Cela doit permettre de simuler, notamment à Spa, une piste humide sur certaines portions et sèche sur d'autres.

L'eau doit évoluer selon :

- Intensité des précipitations.
- Temps écoulé.
- Évaporation approximative.
- Passage des véhicules.
- Drainage simplifié.

Créer quatre modes :

1. Météo fixe.
2. Météo dynamique.
3. Météo historique lorsque disponible.
4. Météo personnalisée.

Utiliser une graine aléatoire configurable.

La météo doit influencer réellement :

- L'adhérence.
- Les distances de freinage.
- Les vitesses en virage.
- Le patinage.
- Les pertes de contrôle.
- La température des pneus.
- Les stratégies.

Ne pas limiter la pluie à un effet graphique.

Les agents ne doivent pas connaître les futurs événements météorologiques exacts.

Ils peuvent recevoir une prévision simulée comportant une incertitude.

Ne pas développer de simulation atmosphérique complexe.

---

# 19. TyreModel — Gestion des pneumatiques

Supporter cinq composés génériques :

- Soft.
- Medium.
- Hard.
- Intermediate.
- Wet.

Chaque type de pneu doit posséder :

- Adhérence nominale.
- Taux d'usure.
- Température optimale.
- Sensibilité à la température.
- Sensibilité à l'humidité.
- Efficacité sur piste mouillée.

Calculer l'adhérence effective à partir de fonctions simplifiées combinant :

- Type de pneus.
- Usure.
- Température.
- Humidité.
- Charge verticale approximative.

Les pneus doivent évoluer selon :

- Distance parcourue.
- Vitesse.
- Forces latérales.
- Freinage.
- Accélération.
- Glissement.
- Conditions météorologiques.

Simuler :

- Échauffement.
- Refroidissement.
- Dégradation.
- Patinage.
- Blocage.
- Perte d'adhérence.
- Aquaplanage approximatif.

Ne pas simuler :

- La composition chimique de la gomme.
- Les déformations complexes du pneu.
- Les phénomènes thermiques détaillés.

Utiliser des coefficients configurables et documentés.

L'interface doit afficher :

- Type de pneus.
- Âge.
- Usure.
- Température.
- Adhérence.
- Risque de glissement.

Les paramètres devront pouvoir être modifiés dans le Sandbox.

---

# 20. StrategyAgent — Stratégies de course

Créer un agent stratégique utilisant initialement des règles et une fonction de coût.

Il doit recevoir :

- Nombre de tours restants.
- Position.
- Écarts.
- État des pneus.
- Type de pneus.
- Météo.
- Prévision météorologique.
- Évolution des temps au tour.
- Temps perdu lors d'un arrêt.
- Trafic.

Il doit pouvoir choisir :

- Continuer.
- Réduire le rythme.
- Augmenter le rythme.
- Entrer aux stands.
- Changer de composé.
- Passer aux Intermédiaires.
- Passer aux Wet.
- Revenir aux pneus slicks.

Comparer les stratégies possibles à partir de leur coût estimé.

Exemple :

- Coût d'un arrêt aux stands.
- Temps perdu avec des pneus usés.
- Risque de glissement.
- Gain estimé après le changement.
- Risque météorologique.

Ajouter éventuellement des simulations Monte-Carlo simples.

Ne pas nécessiter un réseau de neurones pour cette première version stratégique.

Afficher dans le debugger :

- Stratégies évaluées.
- Coûts.
- Hypothèses.
- Décision finale.
- Moment de la décision.

---

# 21. Rendu graphique 2D

La vue 2D doit être le mode principal.

Elle doit présenter :

- Le tracé réel du circuit.
- Les positions des voitures.
- Les identifiants des pilotes.
- Le classement.
- Les écarts.
- Les secteurs.
- Les tours.
- La météo.
- Les pneus.
- Les événements.
- Les trajectoires.

Permettre :

- Zoom.
- Déplacement.
- Sélection d'un pilote.
- Suivi automatique.
- Affichage des informations détaillées.
- Affichage des différentes couches Debug.
- Affichage des trajectoires historiques.

Utiliser Canvas ou Three.js avec une caméra orthographique.

La représentation doit être précise et lisible.

Les voitures doivent être orientées selon leur état réel.

Ne pas utiliser une interpolation le long d'une trajectoire prédéfinie pour masquer l'absence de moteur physique.

---

# 22. Rendu graphique 3D

Créer une scène 3D avec Three.js.

Utiliser des graphismes stylisés Low Poly propres et cohérents.

La priorité est une expérience fluide, pas le photoréalisme.

Créer :

- Surface de piste.
- Dénivelés approximatifs.
- Vibreurs.
- Barrières.
- Zones de dégagement.
- Voie des stands.
- Monoplaces.
- Cockpit.
- Volant.
- Roues.
- Ailerons.
- Halo lorsque pertinent.
- Tribunes simplifiées.
- Décors.
- Ciel.
- Éclairage.

Pour Jeddah, prévoir un environnement nocturne stylisé avec éclairage artificiel optimisé.

Pour Spa, représenter les dénivelés à partir des données disponibles.

Pour Monza, conserver les principales lignes droites et chicanes.

Pour Silverstone, conserver les enchaînements rapides de virages.

Ajouter des effets simples :

- Pluie.
- Projections d'eau.
- Fumée.
- Poussière.
- Étincelles.
- Traces de freinage.

Déclencher ces effets à partir des événements physiques.

Ne pas développer :

- Ray tracing.
- Textures 8K.
- Public complexe animé.
- Destruction avancée.
- Reproduction exacte des bâtiments.
- Effets graphiques excessivement coûteux.

---

# 23. Caméras et transition 2D/3D

Créer un CameraManager.

Supporter initialement :

- Vue 2D globale.
- Vue cockpit 3D.
- Vue extérieure derrière la voiture.
- Vue aérienne 3D.

Les autres caméras sont facultatives.

L'utilisateur doit pouvoir :

1. Sélectionner un pilote.
2. Cliquer sur Cockpit.
3. Observer la course depuis sa voiture.
4. Revenir en 2D.
5. Sélectionner un autre pilote.

La course doit continuer sans interruption.

Ne jamais réinitialiser :

- Positions.
- Vitesses.
- Chronométrage.
- Modèles IA.
- Pneus.
- Météo.
- Stratégies.

Les deux vues doivent utiliser le même snapshot physique.

Prévoir une transition fluide de caméra.

Le cockpit doit afficher :

- Vitesse.
- RPM.
- Rapport.
- Accélérateur.
- Freinage.
- Volant animé.

Ajouter éventuellement des vibrations légères configurables.

---

# 24. AudioEngine — Moteur sonore

L'audio doit constituer une véritable fonctionnalité immersive.

Je souhaite notamment des sons puissants de moteurs atmosphériques V8 et V10, avec des variations de régime, des rétrogradages, des crépitements et des bruits mécaniques.

Ne pas utiliser un unique fichier audio joué en boucle à vitesse constante.

Créer un moteur audio dynamique basé sur :

- RPM.
- Rapport.
- Accélérateur.
- Charge moteur.
- Vitesse.
- Type de moteur.
- Glissement.
- Surface.
- Événements de collision.

## Sons moteur

Créer au minimum deux profils sonores distincts :

- V8 atmosphérique.
- V10 atmosphérique.

Le V6 turbo hybride constitue un profil supplémentaire.

Utiliser :

- Échantillons audio correctement licenciés.
- Synthèse procédurale.
- Harmoniques.
- Variation de pitch.
- Variation de volume.
- Crossfade entre différents régimes.
- Filtrage.

Créer des plages sonores :

- Bas régime.
- Régime intermédiaire.
- Haut régime.
- Limiteur.

## Transmission

Ajouter :

- Changements de rapports.
- Rétrogradages.
- Variations momentanées du régime.
- Coupures sonores correspondant aux changements de rapport.
- Crépitements lorsque pertinents.

## Pneumatiques

Ajouter :

- Crissements.
- Patinage.
- Blocage.
- Frottements latéraux.
- Roulement.
- Dérapages.

L'intensité doit dépendre des valeurs de glissement disponibles.

## Frottements et surfaces

Ajouter :

- Passage sur vibreurs.
- Gravier.
- Herbe.
- Asphalte.
- Frottement métallique.
- Grattage contre une barrière.
- Contacts entre voitures.

## Collisions

Créer des sons distincts pour :

- Contact léger.
- Collision importante.
- Impact contre une barrière.
- Frottement prolongé.
- Débris.

Déterminer l'intensité selon l'impulsion ou la vitesse relative de collision.

## Environnement

Ajouter :

- Vent.
- Pluie.
- Ambiance de circuit.
- Autres véhicules.

## Audio spatial

Utiliser :

- Position relative des sources.
- Atténuation selon la distance.
- Spatialisation stéréo.
- Effet Doppler simplifié.
- Différences entre cockpit et vue extérieure.

Limiter le nombre de sources actives simultanément.

Ajouter des réglages indépendants :

- Volume général.
- Moteurs.
- Pneus.
- Collisions.
- Environnement.

Respecter les restrictions des navigateurs concernant la lecture automatique du son.

Ne pas simuler la combustion physique complète des moteurs.

Ne pas utiliser des fichiers audio extraits illégalement de jeux commerciaux.

Si des ressources sonores ne sont pas disponibles, créer un premier système de synthèse procédurale et signaler clairement ses limitations.

---

# 25. DEBUG MODE — Fonctionnalité obligatoire et prioritaire

Créer un véritable environnement de debugging visuel.

Le Debug Mode doit être développé dès les premières phases du moteur physique.

Il doit être accessible dans les vues 2D et 3D.

Prévoir un panneau avec des catégories activables indépendamment.

L'objectif est de rendre visibles tous les processus invisibles réellement calculés par le simulateur.

Ne jamais générer des valeurs décoratives qui ne proviennent pas du moteur.

## 25.1 Physics Debugger

Afficher les vecteurs :

- Vitesse.
- Accélération.
- Traction.
- Freinage.
- Forces latérales.
- Forces longitudinales.
- Traînée.
- Appui aérodynamique.
- Force résultante.
- Impulsions de collision.

Afficher pour chaque vecteur :

- Direction.
- Sens.
- Valeur numérique.
- Unité.
- Origine.

Permettre de modifier l'échelle de visualisation.

Convention initiale :

- Vert : traction.
- Rouge : freinage.
- Bleu : vitesse.
- Orange : forces latérales.
- Violet : aérodynamique.
- Jaune : résultante.
- Blanc : accélération.

Ajouter une légende.

Ne pas utiliser la même échelle numérique pour des grandeurs physiques incompatibles sans l'indiquer.

## 25.2 Collision Debugger

Afficher :

- Bounding Circles.
- Bounding Boxes.
- OBB.
- Limites de piste.
- Colliders des barrières.
- Colliders des obstacles.
- Points de contact.
- Normales de collision.
- Profondeur de pénétration.
- Impulsions.
- Zones Broad Phase.

Utiliser des couleurs différentes pour :

- Collision active.
- Collision potentielle.
- Obstacle détecté.
- Objet statique.
- Objet dynamique.

## 25.3 Sensor Debugger

Afficher :

- Raycasts.
- Rayons frontaux.
- Rayons latéraux.
- Rayons arrière.
- Cercle de perception.
- Champ de vision.
- Zone de sécurité.
- Zone de freinage.
- Zone de dépassement.
- Points d'intersection.
- Obstacles détectés.
- Distances mesurées.

Les rayons peuvent changer de couleur selon le niveau de risque.

## 25.4 Track Debugger

Afficher :

- Centerline.
- Limites.
- Splines.
- Waypoints.
- Segments.
- Tangentes.
- Normales.
- Courbure.
- Dénivelés.
- Secteurs.
- Zones de freinage.
- Pit lane.
- Position projetée sur la piste.

## 25.5 Trajectory Debugger

Afficher :

- Trajectoire historique.
- Trajectoire actuelle.
- Trajectoire de référence.
- Trajectoire cible.
- Prédiction de trajectoire.
- Points de freinage.
- Apex.
- Erreur latérale.
- Erreur d'orientation.

Les prédictions doivent être distinguées des trajectoires effectivement parcourues.

## 25.6 Tyre Debugger

Afficher :

- Type de pneus.
- Adhérence.
- Température.
- Usure.
- Glissement.
- Forces disponibles.
- Cercle ou ellipse de friction.
- Saturation approximative de l'adhérence.

Si le modèle utilise deux essieux agrégés, afficher les forces au niveau des essieux et non des valeurs artificielles pour chaque roue.

## 25.7 Weather Debugger

Afficher :

- Heatmap d'humidité.
- Température de piste.
- Intensité des précipitations.
- Quantité d'eau.
- Zones à faible adhérence.
- État du WeatherAgent.
- Probabilités de transition.
- Évolution météorologique.

## 25.8 Strategy Debugger

Afficher :

- Stratégie actuelle.
- Pneus prévus.
- Tour estimé de l'arrêt.
- Coût estimé.
- Alternatives.
- Risque météorologique.
- Décision finale.

## 25.9 Audio Debugger

Afficher :

- RPM utilisé.
- Pitch.
- Volume.
- Profil moteur.
- Sources actives.
- Position des sources.
- Sons déclenchés.
- Événements audio.
- Distance à la caméra.

Permettre d'isoler les catégories sonores.

## 25.10 Performance Debugger

Afficher :

- FPS.
- Temps de calcul physique.
- Temps d'inférence.
- Temps de rendu.
- Temps de communication WebAssembly.
- Nombre de véhicules.
- Nombre de raycasts.
- Nombre de collisions.
- Nombre de triangles.
- Draw calls.
- Sources audio actives.
- Mémoire lorsque mesurable.

Ajouter des graphiques historiques.

---

# 26. AI INSPECTOR — Visualisation des réseaux

Créer un panneau permettant d'inspecter le réseau de neurones d'un pilote sélectionné.

Afficher :

- Architecture du réseau.
- Couches.
- Neurones.
- Connexions.
- Valeurs d'entrée.
- Valeurs normalisées.
- Activations.
- Poids lorsque accessibles.
- Biais.
- Valeurs de sortie.
- Temps d'inférence.
- Actions.

Créer une visualisation graphique interactive.

Les neurones doivent changer d'intensité selon leur activation réelle.

Les connexions peuvent représenter :

- Poids positifs.
- Poids négatifs.
- Valeurs absolues.

Prévoir des filtres pour éviter d'afficher simultanément des milliers de connexions illisibles.

Permettre de sélectionner un neurone.

Créer si nécessaire un modèle ONNX de diagnostic exposant les activations intermédiaires.

Le modèle de production peut rester optimisé.

Afficher séparément :

1. Les observations reçues.
2. Les actions demandées par le réseau.
3. Les corrections du contrôleur tactique.
4. Les actions réellement appliquées.

Exemple :

Le réseau demande 90 % d'accélération, mais le contrôleur réduit cette valeur en raison d'un risque de collision.

Afficher cette intervention explicitement.

Ne pas prétendre expliquer parfaitement la décision d'un réseau uniquement à partir de ses activations.

---

# 27. Graphiques et télémétrie

Créer un TelemetryRecorder.

Afficher des graphiques synchronisés concernant :

- Vitesse.
- Accélérateur.
- Freinage.
- RPM.
- Rapports.
- Braquage.
- Accélération longitudinale.
- Accélération latérale.
- Forces.
- Adhérence.
- Température des pneus.
- Usure.
- Humidité.
- Temps au tour.
- Écarts.
- Temps d'inférence.
- Récompenses RL lorsque disponibles.

Permettre :

- Comparaison entre deux pilotes.
- Comparaison entre un pilote réel et son modèle simulé.
- Comparaison entre plusieurs tours.
- Comparaison entre deux configurations météo.
- Comparaison avant et après entraînement.

Permettre de sélectionner une position sur un graphique et de visualiser le point correspondant du circuit.

Utiliser des buffers de taille limitée.

Permettre l'export CSV et JSON.

Ne pas ralentir inutilement la simulation avec des mises à jour graphiques excessives.

---

# 28. Contrôle du temps

Créer un TimeController.

Fonctionnalités :

- Démarrer.
- Pause.
- Reprendre.
- Redémarrer.
- Avancer d'un tick physique.
- Avancer d'une décision IA.
- Avancer d'une seconde.
- Ralentir.
- Accélérer.
- Exécuter sans rendu.

Vitesses initiales :

- 0,25x.
- 0,5x.
- 1x.
- 2x.
- 5x.

Ajouter des vitesses supérieures uniquement si les performances le permettent.

Le changement de vitesse de lecture ne doit pas modifier le pas physique ni les équations.

En pause, l'utilisateur doit pouvoir inspecter tous les états disponibles.

Prévoir un historique limité de snapshots pour analyser les événements récents.

Un système de replay exhaustif pourra être ajouté après stabilisation du MVP.

---

# 29. RaceManager

Créer un gestionnaire de course simplifié.

Il doit gérer :

- Grille de départ.
- Départ.
- Tours.
- Chronométrage.
- Secteurs.
- Classement.
- Écarts.
- Dépassements.
- Arrêts aux stands.
- Abandons.
- Fin de course.

Prévoir un drapeau jaune simplifié lorsqu'un véhicule immobilisé présente un obstacle.

Ne pas implémenter l'intégralité du règlement FIA.

Reporter :

- Safety Car complexe.
- Virtual Safety Car avancée.
- Pénalités réglementaires exhaustives.
- Championnat complet.
- Règlements détaillés par saison.

La simulation doit d'abord être fiable et cohérente.

---

# 30. Mode Sandbox

Créer un laboratoire expérimental permettant de modifier :

- Position d'une voiture.
- Vitesse.
- Masse.
- Puissance.
- Adhérence.
- Température des pneus.
- Usure.
- Humidité.
- Intensité de pluie.
- Obstacles.
- Paramètres de perception.
- Fréquence des décisions IA.

Créer des scénarios reproductibles.

Exemples :

## Scénario Monza

Un pilote arrive trop rapidement dans une chicane.

Observer :

- Freinage.
- Forces.
- Distance d'arrêt.
- Trajectoire.
- Sortie de piste éventuelle.

## Scénario Spa

La pluie commence pendant la course.

Observer :

- Évolution de l'humidité.
- Perte d'adhérence.
- Adaptation de la vitesse.
- Choix des pneus.
- Arrêt aux stands.

## Scénario Silverstone

Deux pilotes négocient un enchaînement de virages rapides.

Observer :

- Forces latérales.
- Trajectoires.
- Stabilité.
- Dégradation des pneus.

## Scénario Jeddah

Une voiture immobilisée constitue un obstacle à proximité d'un virage.

Observer :

- Raycasts.
- Détection.
- Temps estimé avant collision.
- Freinage.
- Évitement.
- Réaction tactique.

Permettre de sauvegarder les configurations de scénarios.

Le Sandbox doit être distinct du mode course standard.

---

# 31. Modes de jeu

Conserver les modes suivants.

## Race Simulation

Lancer une course autonome avec plusieurs pilotes.

## Equal Car

Comparer les pilotes avec des monoplaces identiques.

## Historical Comparison

Comparer une simulation avec des données historiques disponibles.

## What If

Modifier la météo, les pneus ou une condition initiale.

## Time Trial

Tester un agent seul sur un circuit.

## Sandbox

Construire des scénarios expérimentaux.

## AI Laboratory

Analyser les réseaux, les profils et les résultats.

## Human vs AI — Facultatif

Permettre éventuellement à l'utilisateur de prendre le contrôle d'une voiture.

Ne pas développer ce mode avant la validation des agents autonomes.

Reporter le multijoueur en ligne et le championnat complet.

---

# 32. Interface utilisateur

Créer une interface professionnelle inspirée des centres de contrôle de course et des logiciels de télémétrie.

Utiliser :

- Thème sombre.
- Bonne lisibilité.
- Panneaux modulaires.
- Graphiques dynamiques.
- Couleurs cohérentes.
- Interface principalement optimisée pour ordinateur.

Pages principales :

- Dashboard.
- Race Configuration.
- Race Simulator.
- Circuit Library.
- Driver Profiles.
- AI Laboratory.
- Physics Laboratory.
- Telemetry Analysis.
- Settings.

L'écran principal doit contenir :

## Panneau gauche

- Classement.
- Pilotes.
- Écarts.
- Pneus.
- Sélection du véhicule.

## Partie centrale

- Carte 2D.
- Cockpit 3D.
- Overlays Debug.
- Sélecteur de caméra.

## Panneau droit

- Informations du pilote.
- Vitesse.
- RPM.
- Rapport.
- Accélérateur.
- Freinage.
- Stratégie.
- État des pneus.

## Partie inférieure

- Graphiques.
- Contrôles temporels.
- Événements.
- Debug Mode.
- AI Inspector.

Permettre de replier les panneaux.

Prévoir un mode cockpit plein écran.

Éviter les interfaces encombrées lorsque le Debug Mode est désactivé.

---

# 33. Structure du dépôt

Utiliser une arborescence modulaire similaire à celle-ci :

```text
F1-Neural-Racing/
│
├── frontend/
│   ├── public/
│   │   ├── assets/
│   │   │   ├── cars/
│   │   │   ├── circuits/
│   │   │   ├── textures/
│   │   │   └── audio/
│   │   ├── models/
│   │   └── wasm/
│   │
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── rendering/
│       ├── cameras/
│       ├── simulation/
│       ├── audio/
│       ├── ai/
│       ├── telemetry/
│       ├── debug/
│       ├── workers/
│       ├── stores/
│       ├── hooks/
│       └── types/
│
├── simulation_core/
│   ├── include/
│   ├── src/
│   │   ├── physics/
│   │   ├── vehicles/
│   │   ├── tyres/
│   │   ├── tracks/
│   │   ├── collisions/
│   │   ├── sensors/
│   │   ├── weather/
│   │   ├── agents/
│   │   ├── strategy/
│   │   ├── race/
│   │   ├── telemetry/
│   │   └── debug/
│   ├── bindings/
│   ├── tests/
│   └── CMakeLists.txt
│
├── ai_training/
│   ├── collection/
│   ├── preprocessing/
│   ├── profiling/
│   ├── models/
│   ├── imitation_learning/
│   ├── reinforcement_learning/
│   ├── evaluation/
│   └── export/
│
├── circuit_tools/
│   ├── importers/
│   ├── geometry/
│   ├── mesh_generation/
│   └── validation/
│
├── audio_tools/
│   ├── synthesis/
│   └── engine_profiles/
│
├── data/
│   ├── raw/
│   ├── processed/
│   ├── drivers/
│   ├── vehicles/
│   ├── scenarios/
│   └── circuits/
│       ├── monza/
│       ├── spa/
│       ├── silverstone/
│       └── jeddah/
│
├── models/
├── configs/
├── scripts/
├── experiments/
├── tests/
├── reports/
├── docs/
├── .github/
├── AGENTS.md
├── PROJECT_SPEC.md
├── ARCHITECTURE.md
├── ROADMAP.md
├── PHYSICS.md
├── AI_DESIGN.md
├── DEBUG_MODE.md
├── DATA_SOURCES.md
├── PROGRESS.md
├── CHANGELOG.md
└── README.md
```

Ne pas créer des centaines de fichiers vides inutilement.

Créer chaque module lorsque sa phase de développement commence.

---

# 34. Optimisation

L'application doit être conçue pour fonctionner sur un GPU intégré.

Utiliser progressivement :

- Web Workers.
- Typed Arrays.
- Object Pooling.
- Instanced Meshes.
- Lazy Loading.
- LOD.
- Géométries optimisées.
- Textures légères.
- Limitation des particules.
- Limitation des sources audio.
- Regroupement des inférences lorsque possible.
- Regroupement des échanges WebAssembly.
- Interpolation graphique.

Ne charger que le circuit sélectionné.

Ne pas charger simultanément les quatre environnements 3D.

Lorsque la vue 2D est active, suspendre le rendu 3D inutile.

Le Debug Mode doit avoir un coût configurable.

Créer trois niveaux graphiques :

- Low.
- Medium.
- High.

Objectifs initiaux à mesurer sur la machine cible :

- Vue 2D : viser 60 FPS.
- Cockpit 3D : viser au minimum 30 FPS stables.
- Quatre véhicules simultanés dans la première version IA.

Ces objectifs ne constituent pas des performances garanties.

Mesurer avant de procéder à des optimisations complexes.

---

# 35. Tests et validation scientifique

Créer une stratégie de tests complète.

## Tests physiques

Vérifier :

- Accélération.
- Freinage.
- Conservation de l'état.
- Cohérence des unités.
- Traînée.
- Forces latérales.
- Adhérence.
- Collisions.
- Absence de valeurs NaN.
- Stabilité numérique.

## Tests des circuits

Pour chaque circuit :

- Vérifier la longueur.
- Vérifier la fermeture.
- Vérifier les limites.
- Vérifier les coordonnées.
- Vérifier la génération du mesh.
- Vérifier les colliders.
- Vérifier la capacité du pilote de référence à terminer plusieurs tours.

## Tests des agents

Vérifier :

- Cohérence des observations.
- Dimensions des tenseurs.
- Normalisation.
- Sorties.
- Limites des actions.
- Reproductibilité.
- Correspondance PyTorch et ONNX.
- Conduite en boucle fermée.

## Tests météo et pneus

Vérifier :

- Reproductibilité selon la graine.
- Évolution progressive de la pluie.
- Évolution de l'humidité.
- Perte d'adhérence des slicks sur piste mouillée.
- Comportement des pneus pluie.
- Évolution de l'usure.
- Adaptation des stratégies.

## Tests des caméras

Vérifier qu'une transition répétée entre 2D et 3D :

- Ne réinitialise pas la course.
- Ne modifie pas la physique.
- Ne change pas l'état des pilotes.
- Ne crée pas de fuite mémoire importante.

## Tests audio

Vérifier :

- Variation du son avec les RPM.
- Changements de rapports.
- Sons déclenchés par collision.
- Frottements.
- Contrôle des volumes.
- Limitation des sources.

## Tests du Debug Mode

Vérifier que les vecteurs, les zones et les données affichés correspondent à l'état réel du moteur.

Ne pas utiliser des valeurs arbitraires pour simuler un debugger fonctionnel.

## Évaluation scientifique

Comparer :

1. Pilote basé sur des règles.
2. Pilote entraîné par Imitation Learning.
3. Pilote avec amélioration RL si disponible.

Mesurer :

- Erreur de vitesse.
- Erreur du freinage.
- Erreur d'accélérateur.
- Erreur de trajectoire.
- Temps au tour.
- Taux de tours terminés.
- Taux de collisions.
- Taux de sorties de piste.
- Régularité.
- Similarité des profils.
- Temps d'inférence.

Prévoir au moins une expérience utilisant un circuit non présent dans l'entraînement pour mesurer la généralisation.

Ne pas utiliser les résultats de test pour choisir les hyperparamètres.

Ne jamais fabriquer de métriques ou de résultats.

---

# 36. Roadmap obligatoire

Ne pas développer tout le projet simultanément.

## Phase 0 — Initialisation

- Inspection de l'environnement.
- Configuration Git.
- Configuration C++.
- Configuration Python.
- Configuration React.
- Installation des dépendances nécessaires.
- Documentation.
- Tests initiaux.

Critère de validation :

Les environnements nécessaires sont opérationnels ou leurs blocages sont précisément documentés.

## Phase 1 — Données F1

- Collecte FastF1.
- Analyse des données.
- Visualisation des trajectoires.
- Vérification de la disponibilité des données pour les quatre circuits.
- Construction du premier dataset.

Critère de validation :

Des données réelles sont récupérées, identifiées et visualisées correctement.

## Phase 2 — Monza

- Import du tracé.
- Centerline.
- Limites.
- Segments.
- Visualisation 2D.
- Vérification géométrique.

Critère de validation :

Monza est affiché avec une géométrie cohérente et une source documentée.

## Phase 3 — Physique C++

- Véhicule.
- Accélération.
- Freinage.
- Braquage.
- Forces.
- Pas fixe.
- Tests natifs.

Critère de validation :

La voiture réagit aux commandes et respecte les équations implémentées.

## Phase 4 — WebAssembly

- Compilation.
- Bindings.
- Intégration TypeScript.
- Affichage du véhicule.
- Snapshot partagé.

Critère de validation :

Le navigateur exécute réellement le moteur C++.

## Phase 5 — Debug Mode initial

- Vecteurs.
- Colliders.
- Raycasts.
- Limites.
- Trajectoires.
- Graphiques.
- Pause et tick individuel.

Critère de validation :

Les éléments affichés correspondent aux valeurs calculées par le moteur.

## Phase 6 — Pilote autonome

- Pure Pursuit.
- PID.
- Vitesse cible.
- Freinage.
- Suivi de trajectoire.
- Récupération simple.

Critère de validation :

Une monoplace termine plusieurs tours de Monza sans intervention humaine.

## Phase 7 — Premier réseau neuronal

- Driver Profiling.
- Behavioral Cloning.
- Entraînement.
- Évaluation.
- Export ONNX.
- Inférence navigateur.
- Premier AI Inspector.

Critère de validation :

Un véritable modèle entraîné sur des données historiques intervient dans les décisions du pilote.

Le contrôleur de référence ne doit pas être silencieusement présenté comme un modèle entraîné.

## Phase 8 — Cockpit 3D

- Génération du mesh.
- Monoplace Low Poly.
- Cockpit.
- Caméras.
- Transition 2D/3D.

Critère de validation :

La course continue normalement lorsque l'utilisateur change de vue.

## Phase 9 — Audio

- Son moteur V8.
- Variation selon RPM.
- Changements de rapports.
- Pneumatiques.
- Frottements.
- Collisions.

Critère de validation :

Les sons réagissent aux événements et valeurs physiques.

## Phase 10 — Plusieurs agents

- Quatre pilotes.
- Capteurs.
- Collisions.
- Évitement.
- Dépassements simples.
- Défense.

Critère de validation :

Plusieurs agents interagissent sur la même piste et peuvent terminer une course.

## Phase 11 — Météo et pneus

- WeatherAgent.
- TyreModel.
- Piste humide.
- Dérapages.
- Adaptation.
- Debugger météo.

Critère de validation :

Une variation météorologique modifie effectivement le comportement physique.

## Phase 12 — Stratégie

- Pit lane.
- Arrêts.
- Choix des pneus.
- Fonction de coût.
- Strategy Debugger.

Critère de validation :

Les agents peuvent prendre des décisions cohérentes lors d'un changement de météo ou d'une dégradation des pneus.

## Phase 13 — Spa-Francorchamps

- Import.
- Dénivelés.
- Mesh 3D.
- Validation.
- Tests météo.

## Phase 14 — Silverstone

- Import.
- Mesh 3D.
- Validation.
- Tests de forces latérales.

## Phase 15 — Jeddah

- Import.
- Mesh 3D.
- Barrières.
- Éclairage simplifié.
- Tests de perception et collisions.

## Phase 16 — Améliorations IA

- Comparaison des quatre pilotes.
- Amélioration de l'Imitation Learning.
- Reinforcement Learning individuel si nécessaire.
- Généralisation.
- AI Inspector complet.

## Phase 17 — Sandbox et finalisation

- Scénarios.
- Graphiques.
- Exports.
- Comparaison historique.
- Optimisation.
- Tests.
- Documentation.
- Déploiement.

Ne pas commencer une nouvelle phase tant que les critères indispensables de la phase actuelle ne sont pas validés ou que les limitations ne sont pas explicitement acceptées.

---

# 37. Définition du MVP

Le premier MVP doit contenir :

- Application Web fonctionnelle.
- Circuit réel de Monza.
- Une voiture.
- Moteur physique C++.
- Exécution WebAssembly.
- Pilote autonome de référence.
- Vecteurs de forces.
- Raycasts.
- Colliders.
- Graphiques.
- Contrôle temporel.
- Premier dataset réel.
- Premier modèle neuronal fonctionnel.

Le MVP suivant doit ajouter :

- Cockpit 3D.
- Transition 2D/3D.
- Audio dynamique.
- Quatre pilotes.
- Collisions.
- Dépassements simples.

La version finale doit contenir :

- Monza.
- Spa-Francorchamps.
- Silverstone.
- Jeddah.
- Quatre modèles de pilotes entraînés et évalués.
- Météo dynamique.
- Gestion des pneumatiques.
- Stratégies.
- Sons V8 et V10.
- Debug Mode avancé.
- AI Inspector.
- Sandbox.
- Comparaison avec les données historiques.
- Déploiement Web.

Une grille complète de pilotes peut être ajoutée uniquement après validation des quatre premiers agents.

---

# 38. Fonctionnalités hors périmètre

Ne pas développer dans la version actuelle :

- Autres circuits.
- Multijoueur en ligne.
- Graphismes photoréalistes.
- Simulation CFD.
- Suspension automobile avancée.
- Déformation complexe des pneus.
- Destruction avancée des véhicules.
- Simulation acoustique professionnelle.
- Multi-Agent Reinforcement Learning avancé.
- Entraînement obligatoire dans le navigateur.
- Règlement FIA exhaustif.
- Championnat complet.
- Infrastructure Cloud payante.
- Prédiction certaine des résultats de courses réelles.
- Reproduction exacte du talent individuel des pilotes.

Ces fonctionnalités peuvent être conservées dans une liste d'améliorations futures, mais ne doivent pas consommer de temps pendant le développement principal.

---

# 39. Règles de travail obligatoires

Créer un fichier AGENTS.md contenant les règles permanentes du projet.

Créer PROJECT_SPEC.md contenant le présent cahier des charges.

Avant chaque intervention :

1. Inspecter l'état du dépôt.
2. Lire AGENTS.md.
3. Lire PROJECT_SPEC.md.
4. Lire ARCHITECTURE.md.
5. Lire ROADMAP.md.
6. Lire PROGRESS.md.
7. Identifier la phase actuelle.
8. Définir les critères d'acceptation de la tâche.

Pendant le développement :

- Modifier uniquement les fichiers nécessaires.
- Conserver la modularité.
- Éviter les duplications.
- Éviter les fichiers monolithiques.
- Écrire des tests.
- Exécuter réellement les commandes disponibles.
- Corriger les erreurs.
- Documenter les décisions.
- Préserver les fonctionnalités existantes.
- Ne pas introduire de dépendances injustifiées.

Ne pas :

- Inventer des résultats de tests.
- Inventer des données réelles.
- Présenter un mock comme une fonctionnalité terminée.
- Masquer les erreurs avec des valeurs artificielles.
- Remplacer un modèle neuronal indisponible sans signaler le fallback.
- Ajouter des animations prédéfinies pour masquer des problèmes physiques.
- Réécrire l'ensemble du dépôt sans raison.
- Continuer à accumuler des fonctionnalités sur une base instable.

Si une fonctionnalité ne peut pas être implémentée correctement, identifier le blocage et proposer une solution simplifiée.

Les simplifications doivent être explicites.

À la fin de chaque tâche, fournir :

- Résumé des modifications.
- Fichiers modifiés.
- Commandes exécutées.
- Tests exécutés.
- Résultats observés.
- Limitations.
- Bugs connus.
- Instructions de lancement.
- Prochaine étape proposée.

Mettre à jour PROGRESS.md et ROADMAP.md.

Utiliser des commits cohérents lorsque cela est possible.

---

# 40. Première mission immédiate

Commence maintenant.

Ne développe pas immédiatement toutes les fonctionnalités.

Inspecte l'environnement et le dépôt disponibles.

Effectue uniquement la Phase 0 et, si les prérequis sont disponibles, un premier test de collecte FastF1.

Je veux que tu réalises concrètement les éléments suivants :

1. Vérifier les logiciels disponibles.
2. Identifier les versions nécessaires.
3. Initialiser ou analyser le dépôt Git.
4. Créer AGENTS.md.
5. Créer PROJECT_SPEC.md.
6. Créer ARCHITECTURE.md.
7. Créer ROADMAP.md.
8. Créer PROGRESS.md.
9. Créer DATA_SOURCES.md.
10. Créer README.md.
11. Initialiser le projet React et TypeScript.
12. Préparer une configuration minimale C++ et CMake.
13. Préparer un environnement Python.
14. Vérifier la disponibilité d'Emscripten.
15. Préparer les tests initiaux.
16. Créer un premier script de collecte FastF1.
17. Tester la récupération de données historiques de Monza.
18. Vérifier la disponibilité des quatre pilotes sélectionnés.
19. Produire une première visualisation de télémétrie si les données sont accessibles.
20. Documenter les éventuels blocages.

Ne te limite pas à me fournir des explications ou des blocs de code si tu peux réellement créer les fichiers et exécuter les tests dans l'environnement.

Si tu ne peux pas installer un logiciel ou accéder à une source de données, indique-le clairement.

Ne commence pas les phases suivantes sans ma validation.

Construis ce projet comme un produit logiciel professionnel, en privilégiant la qualité, la cohérence physique, l'intelligence artificielle et la fiabilité des résultats.
