# Architecture

Le dépôt sépare le frontend React et TypeScript dans `frontend/`, le moteur C++17 dans `simulation_core/` et les outils Python. La chaîne historique collecte dans `ai_training/collection/` et normalise dans `ai_training/preprocessing/`. Le frontend lit les figures et le rapport JSON associé. `circuit_tools/` importe et valide les lignes cartographiques. La carte Canvas et le scénario natif partagent `data/circuits/monza/2024/circuit.json` comme référence géométrique.

L’API native de `SimulationEngine` reçoit la configuration initiale et une commande par pas. Elle publie un `SimulationSnapshot` qui contient l’état après intégration, le compteur, les commandes appliquées, les forces et l’accélération dans le repère de la voiture. Le scénario en ligne de commande et le pont WebAssembly lisent ces instantanés. [Modèle et équations](PHYSICS.md)

## Pont WebAssembly

`f1_wasm` lie `f1_core` et exporte une ABI C versionnée. Le module crée, réinitialise, fait avancer et libère un moteur via une adresse opaque. Une commande contient les fractions de pédales et l’angle de braquage en radians. Chaque appel à `f1_step` exécute exactement un pas de 1/60 s.

`f1_snapshot` écrit 96 nombres IEEE 754 de 64 bits dans un tampon du moteur avec l’ABI 14. Quatre champs suivent les données ERS et DRS. Ils donnent l’intensité du sillage, les angles de dérive avant et arrière en radians et la fraction estimée de patinage au départ. Deux tampons groupés contiennent les véhicules et leurs commandes. Un tampon météo contient la cellule de chaque véhicule. La boucle d’affichage accumule le temps entre images pour appeler le moteur à pas fixe et borne sa contribution à 100 ms par image. En pause, le bouton de pas individuel appelle le moteur une fois. [Pont C++](simulation_core/src/wasm_bridge.cpp) · [Adaptateur TypeScript](frontend/src/physics/wasmEngine.ts)

Le module binaire est partagé entre les instances. Chaque carte crée sa propre monoplace puis libère son moteur au changement de circuit. La pose vient de la ligne de départ, ou à défaut de la ligne de contrôle, et le cap suit les 100 premiers mètres du tracé.

L’adaptateur transfère les deux anneaux de bord et les segments de barrière dans deux lots successifs. `TrackLimits` trie les segments par abscisse minimale. La largeur maximale des segments borne la recherche par dichotomie, puis le test des enveloppes filtre les intersections. Les lignes blanches délimitent l’adhérence et le roulement. Les rayons et les collisions lisent les protections extérieures. La voie des stands utilise temporairement son propre couloir ouvert. Les scénarios de freinage à Monza et de perception à Jeddah gardent leur couloir d’exercice. Les contacts entre voitures sont résolus pendant l’intégration.

## Pilote de référence

`ReferenceDriver` consomme l’instantané du moteur et la géométrie du circuit. Il produit à 20 Hz l’angle de braquage et les commandes de pédales, que le moteur WebAssembly applique à 60 Hz. La projection s’appuie sur les 25 segments voisins de la dernière position projetée pour rester sur la bonne branche. Les temps simulés proviennent du passage de la station de départ après un tour d’anneau complet, interpolé entre deux observations.

Le contrôleur optimise des décalages latéraux bornés à l’intérieur de chaque circuit. Le cache de trajectoire fournit les mêmes points cibles à tous les pilotes et au calque 2D. Le même contrôleur et le même binaire servent au navigateur et à l’essai autonome sans rendu. Le diagnostic affiche la cible et la projection calculées par le contrôleur, ainsi que les forces et la trajectoire issues du moteur. [Algorithmes et paramètres](PHYSICS.md)

## Pilote neuronal

`ai_training/neural/` calibre le repère des positions OpenF1 sur l’axe OSM de chaque séance, puis entraîne quatre MLP PyTorch. Le manifeste versionne la normalisation, les partitions, les métriques et les empreintes des quatre exports. Chaque séance complète appartient à une seule partition. Les sorties ONNX couvrent les prédictions et les activations intermédiaires.

Le frontend calcule les mêmes quinze observations de courbure sur une grille de stations espacées d’au plus 5 m. ONNX Runtime Web calcule les prédictions en un lot lors du premier chargement de chaque couple circuit et profil. À 20 Hz, le contrôleur utilise la sortie à la station la plus proche. Il transforme la prédiction en allure, applique ses limites et transmet les pédales et le braquage au moteur à 60 Hz. L’inspecteur affiche la demande du réseau, chaque correction dans son ordre d’application et les commandes de l’instantané physique. Un diagramme utilise les activations ONNX, les poids et les biais du manifeste. Si le chargement échoue, le mode neuronal affiche l’erreur et le mode à règles reste accessible.

Le comparatif vérifie les empreintes des modèles et affiche un tour avec départ arrêté puis un tour lancé sur chacun des quatre circuits. Les essais WebAssembly utilisent les mêmes conditions avec chaque profil. Le relevé de qualifications gardé pour le test fournit les métriques de prédiction, dont l’erreur sur les vitesses relevées à partir de 200 km/h. La pole officielle et l’écart simulé sont affichés à Jeddah.

Les réglages de style adaptent l’anticipation du virage, le point de freinage et les décisions de dépassement sur une enveloppe de vitesse commune. Ils complètent les prédictions ONNX. La défense de Verstappen décale sa ligne si les conditions et l’espace le permettent.

## Contre-la-montre

`TimeTrial` consomme les instantanés du moteur et la carte partagée. Le chrono démarre au franchissement de la ligne après une prise d’élan de 120 m. Les secteurs utilisent les repères estimés de la carte et interpolent les passages. Les tours valides alimentent le comparatif avec les temps simulés sur le sec et les secteurs observés en qualifications 2024.

Le navigateur enregistre le meilleur tour par circuit et réglage météo et gomme, avec des positions échantillonnées à 10 Hz et les passages de ligne interpolés. `TimeTrial` interpole le fantôme selon le temps et calcule l’écart à distance parcourue égale. `drivingGuide` produit les segments affichés en 2D et en 3D à partir de la trajectoire et de l’instantané du moteur. Le fantôme et le guide sont des éléments d’affichage.

Le fantôme de qualification utilise les temps estimés et les coordonnées OpenF1 alignées sur la carte. Il interpole les positions entre les échantillons du tour archivé. Le coach compare des fenêtres de virage estimées par courbure et annonce les écarts disponibles. `CornerPractice` relance un tronçon avec une prise d’élan et mémorise le passage précédent pour les mêmes réglages. L’aide de trajectoire est commune aux modes et son état est mémorisé dans le navigateur.

## Course

`RaceSession` organise une grille de quatre ou vingt pilotes. Les quatre profils ONNX existants utilisent leur contrôleur hybride. Les autres pilotes utilisent le contrôleur à règles et le classement indique ce mode. Sur la grille complète, les quatre premières places suivent le classement relatif des tours de qualification OpenF1 2024 déjà archivés par le projet. Les seize places suivantes suivent l’ordre simulé du projet. Un même appel WebAssembly avance tous les véhicules à chaque pas. Le C++ résout les contacts et attribue les intersections de rayons. Le classement suit la distance projetée, puis le temps de passage à l’arrivée. Le changement de pilote suivi sélectionne l’instantané à afficher et à sonoriser. [Effectifs du premier Grand Prix 2024](https://www.formula1.com/en/results/2024/races/1229/bahrain/starting-grid)

Sur la grille complète, `raceTactics` estime les distances de suivi et réserve une voie de dépassement lorsque la géométrie, l’adhérence et les voitures voisines le permettent. Le pilote conserve son décalage jusqu’à dégager la trajectoire principale ou se laisser distancer pour s’y rabattre. Les demandes de DRS et d’ERS utilisent les autorisations et les limites du moteur. La détection des dépassements affichés s’appuie sur les écarts entre voitures dans les instantanés simulés.

Chaque pilote de course possède un `StrategyAgent` évalué à 1 Hz. Il demande au C++ l’adhérence prévisionnelle du train actuel et des cinq gommes neuves. Une fois un arrêt décidé, `PitLane` pilote les raccordements et le passage aux stands à partir de la position physique. Il fournit une voie de circulation et des emplacements de service latéraux. La carte 2D, le maillage 3D et les équipes aux stands utilisent ces emplacements et les mêmes bords. Le moteur reçoit les bords ouverts de la branche durant ce passage et retrouve les bords de la piste à la sortie. Le chronomètre reporte la position dans la voie sur l’anneau principal, avec un repère de passage au droit de la ligne. Les commandes de pédales et le remplacement de la gomme sont appliqués dans le moteur.

En course contre l’IA, la voiture sélectionnée accepte le clavier ou une manette standard. Un arrêt demandé est pris en charge à l’approche de l’entrée et relaie la conduite au joueur à la sortie. Un véhicule immobilisé peut déclencher un drapeau jaune dans sa zone. Le contrôle IA baisse alors sa vitesse d’approche. Le replay conserve quinze secondes d’instantanés et mémorise la séquence qui précède le dernier choc ou dépassement détecté.

Le C++ calcule le sillage depuis les positions du début du pas, puis applique la variation de traînée et d’appui avant d’intégrer les voitures. `RaceSession` pilote les feux et compare le déplacement réel au seuil de départ anticipé. Il projette les positions sur la voie des stands pour détecter les excès de vitesse et ajoute les pénalités aux temps d’arrivée. Les zones de contrôle, les emplacements d’arrêt, les panneaux et les garages partagent la géométrie de `PitLane`. Les deux vues animent les mécaniciens à partir de la progression du service.

La stratégie calcule les besoins d’arrêt de chaque voiture. Dans les courses de 1 à 20 tours, `teamStrategy` combine un profil simulé de constructeur et une variation tirée au lancement. La graine de stratégie est indépendante de la graine météo et figure dans l’export JSON. Le joueur peut reprendre la décision manuellement. Dans une course d’au moins trois tours, un arrêt est obligatoire pour être classé. Un arrêt pour la météo, les pneus ou les dégâts satisfait aussi cette règle. Les équipiers partagent un box et patientent en retrait quand il est occupé. La stratégie estime leur attente et peut décaler un arrêt si les pneus, les dégâts et les tours restants le permettent. Une voiture prête à quitter son box donne la priorité aux voitures en mouvement dans la voie de circulation. Au raccord avec la piste, `pitMerge` estime les créneaux à partir de la position et de la vitesse du trafic. Le pilote ajuste son allure d’approche et peut s’arrêter si le créneau immédiat est fermé. Le HUD interprète les angles de dérive et le sillage. La radio lit les événements de course, les écarts et l’état simulé des pneus et de la météo. Sa voix utilise une synthèse française locale lorsqu’elle est disponible.

La tour de chronométrage affiche les temps au tour, la gomme, les passages aux stands et les pénalités à partir de `RaceView`. Les écarts en secondes utilisent les derniers repères de 50 m franchis par les deux voitures, avec interpolation entre deux positions projetées sur l’axe. Le premier chronomètre part à l’extinction des feux. L’interface place la tour à gauche du circuit sur ordinateur et les réglages à droite dans un panneau défilant.

`ManualPit` prend le contrôle après identification géométrique de l’entrée. Le couloir, les dix garages et les emplacements d’arrêt partagent la géométrie de `PitLane`. Chaque paire de coéquipiers partage un box. En conduite libre, le chrono cumulatif et le chrono au tour suivent les instantanés du moteur, y compris pendant le passage aux stands. La caméra rapprochée s’applique au service en 3D. Les deux vues lisent l’horloge du box pour la dépose et la repose des composants. Les dix carrosseries sont des interprétations procédurales des monoplaces de 2024 avec des numéros distincts et une physique commune.

## Entraînement NEAT

`TrainingLab` lance un worker navigateur avec le circuit sélectionné et une graine. Le worker instancie le moteur C++ via WebAssembly. Il réinitialise la même voiture à chaque essai, applique les sorties du réseau à 20 Hz et intègre à 60 Hz. Les entrées couvrent les huit rayons, la vitesse longitudinale et latérale, le lacet et le braquage. L’évaluateur utilise l’axe cartographié pour mesurer le progrès et conserve la trace du meilleur essai. Les coordonnées, l’axe, les tours historiques et le pilote de référence restent hors des entrées du réseau. Le navigateur peut suspendre le calcul et exporter le génome et les échantillons en JSON.

`TrainingViewport` reçoit des instantanés échantillonnés du candidat observé. La carte, le suivi 2D et les caméras 3D utilisent le même véhicule simulé et la même géométrie que la course. Le worker conserve des instantanés à 10 Hz simulés pour la relecture du meilleur essai et publie les fins d’essai par génération. Le débit de l’aperçu en direct est limité à environ douze instantanés par seconde réelle. La relecture a ses propres commandes et le calcul peut continuer pendant sa consultation.

Le réseau évolue à partir de connexions directes aléatoires. Les mutations ajustent les poids, ajoutent une connexion ou insèrent un nœud. Le croisement aligne les connexions par identifiant d’innovation. La spéciation regroupe les topologies proches et partage la sélection selon leur fitness ajustée. Cette variante utilise des réseaux sans récurrence. L’épisode s’arrête en cas de collision, de sortie de plus de 0,60 m, de stagnation ou de dépassement du budget de temps. La distance valide est mesurée sur l’axe avec une variation bornée par le mouvement physique. Pour un tour complet, le score privilégie le meilleur temps. [Article original de Stanley et Miikkulainen](https://nn.cs.utexas.edu/downloads/papers/stanley.ec02.pdf)

## Sandbox et télémétrie

Le sandbox possède sa propre session d’écran et crée des instances C++ temporaires. `SandboxSession` réutilise `RaceSession` pour l’averse de Spa et le duel de Silverstone, `JeddahExercise` pour l’obstacle, et le pas individuel pour l’essai de freinage. La configuration JSON versionnée se valide à l’import et se sauvegarde dans le navigateur. La lecture de ×0,25 à ×5 multiplie le temps accumulé par le navigateur. Le calcul sans animation avance les mêmes pas par tranches de 12 ms de calcul et publie l’instantané lorsqu’il s’arrête ou passe en pause.

`TelemetryRecorder` garde deux essais consécutifs par écran et jusqu’à 18 001 échantillons récents par véhicule et par essai. Les courbes échantillonnent à 10 Hz et conservent des états de fin et de pause supplémentaires. Les exports contiennent le temps physique, la provenance et les colonnes en SI. Le JSON contient en plus la configuration et distingue les valeurs manquantes. Le graphique de comparaison relie la station à l’axe commun du circuit. Le diagnostic temps réel garde son propre historique recentré sur 60 s.

## Météo et pneumatiques

`WeatherSession` possède un agent météo C++ commun. À chaque pas, elle projette les positions sur l’axe et transmet les zones traversées à l’agent. Les conditions locales alimentent le modèle de pneus de chaque monoplace avant l’intégration. Le choix de pilote ou de caméra conserve l’état des gommes et l’horloge météo. Le tableau de bord lit l’humidité à 10 Hz. Le pilote adapte sa vitesse à l’adhérence publiée et garde davantage de distance sur piste humide.

Le réglage **Gestion des pneus** choisit un train fixe ou laisse `WeatherSession` sélectionner le composé de départ d’après l’eau et la pluie de la zone initiale. En course contre l’IA, le même choix active ou désactive les arrêts automatiques pour la voiture du joueur. Le joueur peut modifier ce choix en course pour les arrêts à venir. Un arrêt déjà engagé suit son service prévu. Les autres pilotes continuent d’appliquer leur stratégie.

## Vues 2D et 3D

`CircuitView` possède une seule instance de la simulation et choisit son rendu. Le suivi 2D centre la carte en aval de la monoplace à partir de son cap. La scène Three.js transforme les coordonnées en `(est, altitude relative, −nord)`. Ses rubans de piste reprennent les deux anneaux de bord. Les caméras du cockpit, de poursuite et aérienne se positionnent dans le repère de la même monoplace. À Spa, le profil partagé alimente le gradient appliqué dans le moteur et fixe les hauteurs des rubans, du terrain et des caméras.

La scène 3D charge uniquement le circuit sélectionné. Elle dessine à chaque instantané ou changement de caméra et libère les ressources WebGL au retour à la carte. Les overlays consomment les rayons, les forces, les contacts et l’historique du moteur. Les gouttes de taille variable sont calculées dans un volume en coordonnées monde autour de la caméra. Leur dérive accumule le vent au fil du temps et leur projection tient compte de la vitesse de la voiture. Le matériau de la chaussée ajoute des impacts et ondulations brèves sur ses surfaces pavées, en plus du film d’eau estimé depuis le dernier instantané. Les projections des roues disposent d’un tampon dimensionné sur la grille complète. Le ciel, la pluie, les projections des roues et le rendu Canvas partagent le temps de simulation. Le volant et les roues avant suivent le braquage. Le cockpit et l’audio partagent une estimation du régime et du rapport fondée sur la vitesse longitudinale, l’accélérateur, un rayon de roue de 0,345 m et huit rapports fixes.

En course autonome à vingt, `RaceDirector` dirige la caméra TV à partir des instantanés. `RaceSession` renseigne les pilotes qui se dépassent et les contacts significatifs dès le pas où ils sont détectés. La réalisation privilégie ces événements, les duels et les services aux stands. Elle réserve des plans aux pilotes les moins récemment montrés. En course, elle maintient le pilote suivi au moins 3 s simulées et effectue une rotation après 4,5 s en plan courant ou 5,5 s en plan d’action. Un événement récent peut alors ouvrir un autre plan d’action après 4,5 s. `CameraManager` élargit le cadrage pour deux voitures proches et espace de 2 s simulées les changements d’angle autour d’une même voiture. La sélection des plans dirige le rendu, le son et le replay à partir du pilote suivi. Le classement permet de verrouiller immédiatement un pilote et le bouton **Réalisation auto** rétablit la rotation.

`trackSurroundings` calcule les segments de protection à partir des bords 2024. Les vues 2D et 3D et le pont C++ consomment les mêmes points. Le calcul laisse les voies de course et des stands dégagées selon leur largeur modélisée. Les surfaces latérales et les repères de décor utilisent l’axe, les virages nommés et le relief disponible.

À Jeddah, `floodlightMap` combine les contributions des 176 mâts dans une texture fixe en coordonnées monde. Le rendu échantillonne cette texture sur l’asphalte, le terrain, les barrières et les carrosseries. Les 176 halos partagent un lot de points avec une taille minimale à l’écran. La météo atténue les éléments distants de façon progressive. L’exercice fait avancer deux voitures en un pas groupé, la seconde restant freinée. Le diagnostic lit les rayons et les contacts du moteur.

## Audio

Le navigateur crée un contexte Web Audio après activation volontaire. Deux tables d’ondes par profil V8 et V10 modélisent l’admission et l’échappement à partir des ordres de combustion. Un troisième oscillateur ajoute les vibrations mécaniques. Le bruit filtré réagit à la charge et les impulsions courtes reproduisent les rapports, les relâchements d’accélérateur et les impacts. Les automations lissent les paramètres. Les gains par catégorie, la saturation douce du moteur et un compresseur contrôlent le mixage. [Spécification Web Audio](https://www.w3.org/TR/webaudio-1.0/)

Le rendu audio continu lit le dernier instantané publié. Les changements de rapport et les impacts sont observés à chaque pas physique, y compris lorsqu’une image couvre plusieurs pas. Les impacts utilisent le point de contact pour la stéréo, et le mixage reprend la distance de la caméra 3D à la voiture. Les vues 2D utilisent une distance d’écoute virtuelle. Le cockpit applique un filtre plus feutré, et la pause coupe le signal avec un fondu court.

| Composant prévu | Responsabilité |
| --- | --- |
| Données et géométrie | Collecter, qualifier et versionner les observations historiques. Construire une représentation commune des circuits en mètres. |
| Entraînement et validation | Extraire les profils, entraîner et évaluer hors navigateur, puis exporter les modèles et leur normalisation. |
| Moteur C++ | Faire évoluer véhicules, piste, collisions, capteurs, météo, stratégie et course. Le moteur possède l’état physique. |
| Pont WebAssembly et inférence | Transmettre les actions au moteur et publier des instantanés typés. Calculer les décisions neuronales côté navigateur à la cadence prévue. |
| Rendu, audio et interface | Consommer les instantanés pour les vues 2D et 3D, l’audio, la télémétrie et les outils de diagnostic. |

## Contrats prévus

- Le moteur tourne à pas fixe, initialement 60 Hz. Les décisions IA visent 10 à 20 Hz, la stratégie environ 1 Hz ou sur événement. Ces fréquences seront mesurées.
- Le moteur construit les observations à partir de l’état courant, applique les actions disponibles et publie un instantané après le pas. Les vues peuvent interpoler l’affichage entre deux instantanés.
- Les essais déterministes utilisent des actions enregistrées ou une inférence synchronisée et des graines explicites. Le moteur doit fonctionner sans rendu.
- Les frontières entre source publique, valeurs dérivées et simulation doivent apparaître dans les métadonnées. Les rapports préciseront les profils de véhicule, le partage entraînement/test et les limites des mesures.

Les phases et leurs critères figurent dans [ROADMAP.md](ROADMAP.md). Le cahier des charges de référence est [PROJECT_SPEC.md](PROJECT_SPEC.md).
