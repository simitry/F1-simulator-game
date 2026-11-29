# F1 Neural Racing Simulator

Projet de simulateur de course autonome pour navigateur. Le moteur C++17 tourne à pas fixe dans le navigateur via WebAssembly. Le frontend local affiche quatre cartes 2024 et les trajectoires historiques des qualifications.

## Prérequis

| Outil | Version attendue |
| --- | --- |
| Git | Git 2.x |
| Node.js et npm | Node.js 24 LTS recommandé. Vite accepte Node.js 20.19+ sur la branche 20, ou 22.12+. npm est fourni par Node.js. |
| Python | Python 3.12 recommandé pour l’environnement local. |
| CMake et compilateur C++ | CMake 3.20 ou plus récent. Compilateur avec bibliothèque standard C++17. |
| Emscripten | SDK 4.0.23 pour régénérer les modules WebAssembly livrés avec le frontend. |

Références des prérequis du navigateur et de la collecte. [Vite](https://vite.dev/guide/) · [Node.js](https://nodejs.org/en/about/previous-releases) · [FastF1](https://pypi.org/project/fastf1/)

## Lancement sur Windows

Les commandes suivantes partent de la racine du dépôt dans PowerShell.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Ouvrir l’adresse locale affichée par Vite. Pour vérifier et compiler le frontend, lancer `npm.cmd --prefix frontend test` et `npm.cmd --prefix frontend run build`.

Le sélecteur **Circuit cartographié** ouvre les cartes de Monza, Spa-Francorchamps, Silverstone et Jeddah. Elles affichent les bords estimés, l’axe, les stands et les repères. Les boutons règlent le zoom et le glissement déplace la carte. Le panneau **Trajectoires et télémétrie historiques** charge les rapports locaux décrits ci-dessous. Pour générer ces rapports sur un nouveau poste, lancer la collecte puis démarrer ou redémarrer Vite.

**Lancer l’essai** applique l’accélérateur pendant 6 s puis le frein pendant 4 s. **Conduire au clavier** donne le focus à la carte 2D vue de dessus. Utiliser ↑ pour accélérer, ↓ pour freiner et ← → pour braquer. La réinitialisation ou le changement de circuit replace la monoplace à son point initial.

**Contre-la-montre** place la monoplace 120 m avant la ligne pour un départ lancé. Termine un tour valide pour enregistrer ton record local. Au tour suivant, le fantôme rejoue ce record et le panneau donne ton écart et tes temps par secteur. **Aide de trajectoire** affiche en 2D et en 3D où relâcher ou freiner en fonction de l’allure et de l’adhérence.

**Aide de trajectoire** est accessible dans tous les modes et mémorise ton choix. En contre-la-montre, le sélecteur **Fantôme** permet de choisir un tour de qualification 2024 reconstruit à partir d’OpenF1. Après un tour valide, le **Coach** compare les pertes de temps, le freinage et la vitesse de sortie par virage. Les positions, fenêtres et écarts historiques sont estimés. **Entraînement par virage et réglages** permet de refaire un tronçon et de modifier l’appui et la répartition du freinage pour le prochain départ.

**Course contre l’IA** donne le volant du pilote sélectionné et laisse les dix-neuf autres à l’IA. **Course à 20** fait rouler la grille complète sans joueur. **Course à 4** conserve le groupe de comparaison historique. Les véhicules portent les numéros et les couleurs de leur constructeur de début 2024. Les seize nouveaux pilotes utilisent un contrôleur à règles, identifié par **R** dans le classement. La tour affiche le tour, les chronos, les pneus, les arrêts et les pénalités. Clique sur un pilote pour le suivre.

**Conduire au clavier** démarre le chrono de la session et du tour. Engage-toi dans la voie des stands avant le garage pour déclencher la prise en charge. Le freinage automatique ramène la voiture sous **80 km/h**, puis le pilote des stands te rend la main au raccord de sortie. En 3D, la caméra montre automatiquement le changement de roues et, selon les dégâts, le remplacement de l’aileron. Le service dure 2,8 s pour les pneus, 7 s pour les pneus et l’aileron ou 12 s si la suspension ou le groupe moteur sont touchés.

En course, l’équipe programme les arrêts selon les dégâts, l’usure, la durée de vie des pneus et la météo. À partir de trois tours, chaque pilote doit faire au moins un arrêt. Tu peux choisir le composé dans **Demander un arrêt**.

Attends l’extinction des cinq feux rouges avant d’accélérer. Le classement affiche le temps de réaction et ajoute 5 s au résultat en cas de départ anticipé. Le HUD indique le patinage, le sous-virage, le survirage et le sillage. La radio affiche les alertes de pneus, de trafic et de météo, avec une voix facultative si le navigateur dispose d’une voix française locale.

Dans la voie des stands, la limite est de **80 km/h**. Le limiteur démarre activé et **P** le bascule. Un excès entraîne **5 s** ajoutées au classement. Le panneau **Stratégie** compare l’usure et les options de gomme. **Arrêts automatiques selon la stratégie** est activé par défaut en course. Les stands de Red Bull, Mercedes, Ferrari et McLaren affichent leur équipe et les mécaniciens interviennent lors du service.

Au clavier, maintiens **D** pour demander le DRS et **E** pour déployer l’ERS. Avec une manette standard, utilise le stick gauche et les gâchettes pour conduire, **X** pour le DRS et **A** pour l’ERS. Le DRS s’ouvre sur les longues lignes droites estimées et se ferme au freinage. **Caméra TV** suit la course depuis des points fixes. **Replay · 15 s** rejoue les instantanés à demi-vitesse et **Dernier incident** ouvre la séquence d’un choc ou d’un dépassement.

**Diagnostic** affiche les forces, les huit rayons, les contacts et la trajectoire sur la carte. **Voir les mesures et les graphiques** donne accès aux composantes, aux distances et aux courbes de vitesse, de commandes et de force. Mettre l’essai ou la conduite en pause puis cliquer sur **Avancer d’un pas** pour faire avancer le moteur de 1/60 s. En conduite manuelle, ce bouton reprend la dernière commande appliquée. Les dégagements sont franchissables et leur moindre adhérence reste simulée.

**Pilote autonome** lance le contrôleur de référence à règles. Il suit l’axe, anticipe les freinages et calcule ses temps au passage de la ligne de départ ou, à défaut, de la ligne de contrôle. Le panneau affiche la vitesse cible, les tours et les chronos simulés. Le calque **Trajectoire** du diagnostic affiche également le point visé par le pilote.

Choisir un **Profil de télémétrie**, puis cliquer sur **Pilote neuronal** pour utiliser les modèles ONNX de Verstappen, Hamilton, Leclerc ou Norris. Le pilote à règles assure le braquage, applique les pédales et peut corriger l’allure demandée. **Voir l’inférence** ouvre l’inspecteur pour filtrer les connexions, lire les activations et suivre les corrections. **Comparer les quatre pilotes** affiche les tours à voiture égale et les erreurs de prédiction sur la séance de test de Jeddah.

**Carte 2D** affiche le circuit entier et **Suivi 2D** cadre la monoplace de dessus. **Cockpit**, **Poursuite** et **Aérienne** ouvrent les vues 3D. Le passage d’une vue à l’autre conserve la conduite et le chrono. Les flèches fonctionnent dans toutes les vues. Les pédales du cockpit reflètent les commandes appliquées et son rapport et son régime sont des estimations d’affichage. La 3D se charge à la demande dans un navigateur compatible WebGL 2. [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html)

Les protections des quatre circuits sont visibles dans les deux vues. En conduite et en course, la voiture peut franchir une ligne blanche et traverser le dégagement avant de heurter une protection. À Jeddah, les projecteurs sont actifs dans **Suivi 2D**, **Cockpit**, **Poursuite** et **Aérienne**. Les positions des protections, projecteurs et bâtiments sont estimées à partir du tracé 2024. [Sources des circuits](data/circuits/README.md)

Clique sur **Activer le son**, puis lance un essai ou démarre le pilotage. **Réglages audio** permet de choisir le V8 ou le V10, d’ajuster les volumes et d’isoler le moteur, les pneus, les contacts ou le vent. Le **Diagnostic** indique les changements de rapport, les impacts détectés et la fréquence utilisée par le synthétiseur.

Choisis **Durée de course**, puis lance **Course à 20** ou **Course à 4** pour comparer Verstappen, Hamilton, Leclerc et Norris. Avec météo et pneus actifs, les pilotes décident de leur rythme et de leurs changements de gomme. **Diagnostic** détaille les coûts et affiche le journal des stands.

Dans **Course à 20**, choisis **Caméra TV** pour suivre la réalisation automatique. Le bandeau indique le pilote ou les deux pilotes à l’écran et le motif du plan. Clique sur un pilote dans le classement pour rester sur lui. **Réalisation auto** relance la couverture du peloton.

Ouvre **Météo et pneus** avant de partir pour choisir le scénario et le composé. Le réglage couvre le sec, la piste humide, la pluie évolutive, la pluie personnalisée et le rejeu OpenF1. **Diagnostic** affiche l’eau par portion, la température, l’adhérence, la dérive et l’usure. Le scénario **Référence · adhérence fixe** permet de rejouer les essais des phases précédentes.

À Spa-Francorchamps, la carte repère Eau Rouge et Raidillon. **Poursuite** et **Cockpit** suivent le relief du circuit. **Diagnostic** affiche l’altitude estimée, la pente et la force de gravité appliquée à la monoplace.

À Silverstone, la carte surligne Maggotts–Becketts–Chapel. **Diagnostic** conserve les pointes d’accélération latérale, les efforts des pneus et la durée du dernier passage de la voiture suivie.

À Jeddah, **Obstacle en virage** démarre un exercice dans le premier enchaînement, avec une monoplace arrêtée. Le suivi 2D affiche les rayons et le panneau mesure le moment de la détection, le freinage et l’évitement. **Cockpit** permet d’observer le même exercice avec les murs et l’éclairage nocturne.

À Jeddah, **Collision au clavier** place une monoplace immobilisée devant toi en ligne droite. Accélère pour tester le choc ou contourne-la. Après l’impact, la conduite continue avec les dégâts affichés sous la vitesse. **Réinitialiser** remet la voiture en état.

### Entraînement NEAT

Choisis un circuit puis ouvre l’onglet **Entraînement NEAT**. Les poids sont initialisés aléatoirement et évoluent avec la topologie à partir des essais simulés. Le panneau affiche la meilleure distance valide, le chrono si un tour est terminé et la progression des générations. **Exporter le pilote** télécharge un JSON avec le meilleur réseau et ses données simulées. Exporte le résultat avant de changer d’écran ou de circuit.

### Scénarios expérimentaux et télémétrie

Choisis **Scénarios expérimentaux** sous le simulateur. Monza propose un freinage tardif, Spa une averse et des changements de pneus, Silverstone un duel dans l’enchaînement rapide, et Jeddah une voiture arrêtée. Les réglages avancés couvrent notamment la masse, la puissance, l’état des pneus, l’humidité, la portée des capteurs et la fréquence du pilote. **Sauvegarder** conserve un scénario par circuit dans le navigateur. Le fichier JSON permet de le restaurer et de le partager.

**Lancer le scénario** permet de suivre l’essai en direct. **Calculer sans animation** exécute les mêmes pas physiques jusqu’au résultat. En pause, tu peux avancer d’un pas, d’une seconde ou d’une décision pour les scénarios pilotés. La vitesse de lecture agit uniquement sur le temps d’affichage. En 3D, **Qualité 3D** indique les trois niveaux de rendu.

Ouvre **Télémétrie et comparaison historique** pour superposer deux véhicules, deux tours ou les deux derniers essais du même écran. L’axe de position permet de comparer la vitesse, les pédales et le frein observé et de reporter un point sur la carte. Les exports CSV et JSON contiennent les échantillons simulés. Le JSON inclut le réglage de l’essai et les unités figurent dans les noms de colonnes.

Les courbes historiques intégrées se régénèrent depuis le jeu de données des qualifications.

```powershell
.\.venv\Scripts\python.exe -m experiments.export_historical_traces data/processed/qualifying-2024/v1-bcda6921b388
```

### Géométrie de Monza

La [définition du circuit](data/circuits/monza/2024/circuit.json) est incluse dans le dépôt. La commande la reconstruit hors ligne à partir de l’instantané OSM versionné.

```powershell
.\.venv\Scripts\python.exe -m circuit_tools.build_monza
.\.venv\Scripts\python.exe -m pytest circuit_tools/tests
```

`CircuitImporter` lit les lignes GeoJSON WGS84, les CSV en `lon,lat` ou `x_m,y_m` et les JSON `points` avec un `coordinate_system` explicite. La [fiche des circuits 2024](data/circuits/README.md) couvre les quatre reconstructions, leurs sources et leurs approximations.

### C++17

Avec Visual Studio Build Tools et la charge de travail C++ pour Windows.

```powershell
cmake -S simulation_core -B build/native
cmake --build build/native --config Release
ctest --test-dir build/native -C Release --output-on-failure
```

Sur le poste initialisé, la variante suivante réutilise le compilateur LLVM-MinGW portable et les exécutables du SDK Android.

```powershell
$toolBin = (Resolve-Path 'build/toolchain/llvm-mingw-20261117-ucrt-x86_64/bin').Path
$cmakeBin = Join-Path $env:LOCALAPPDATA 'Android/Sdk/cmake/3.22.1/bin'
$env:Path = "$toolBin;$cmakeBin;$env:Path"
$compiler = (Join-Path $toolBin 'clang++.exe').Replace('\', '/')
cmake -S simulation_core -B build/windows -G Ninja "-DCMAKE_CXX_COMPILER:FILEPATH=$compiler" -DCMAKE_BUILD_TYPE=Release
cmake --build build/windows
ctest --test-dir build/windows --output-on-failure
```

Documentation d’installation. [CMake](https://cmake.org/download/) · [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) · [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261117) · [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html)

Une fois l’environnement Python prêt, reproduire l’essai de traction et de freinage à Monza depuis le même shell. Adapter le chemin du binaire si une autre configuration CMake est utilisée.

```powershell
.\.venv\Scripts\python.exe -m experiments.run_monza_physics --executable build/windows/f1_scenario.exe
```

Les résultats simulés sont écrits dans `reports/local/physics-phase3/` au format CSV, PNG et JSON. Le scénario utilise la pose de départ issue de la carte. [Paramètres et équations de la monoplace](PHYSICS.md)

### WebAssembly

Les modules générés sont livrés dans `frontend/src/physics/generated/`. Le lancement de Vite les utilise directement. Pour les régénérer après une modification C++, installer et activer Emscripten 4.0.23, ajouter CMake et Ninja au PATH et lancer ces commandes dans le shell où Emscripten est actif. [Installation du SDK Emscripten](https://emscripten.org/docs/getting_started/downloads.html)

```powershell
emcmake.bat cmake -S simulation_core -B build/wasm -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build/wasm
cmake --install build/wasm --prefix "$PWD/frontend/src/physics/generated"
node simulation_core/tests/wasm_parity.mjs build/windows/f1_scenario.exe
```

Le test de parité utilise l’exécutable natif construit à l’étape précédente. Avec Visual Studio, passer son chemin sous `build/native/Release/`. Le test contrôle aussi le transfert d’une piste de référence, les rayons et les contacts.

Pour vérifier les tours autonomes et la récupération après un départ décalé, lancer sous Node.js 24 la commande qui utilise le binaire WebAssembly livré et les géométries versionnées.

```powershell
node simulation_core/tests/reference_driver.mjs
```

### Python et essai Monza

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ai_training/requirements.txt
.\.venv\Scripts\python.exe -m pytest ai_training/tests
.\.venv\Scripts\python.exe -m ai_training.collection.collect_monza
```

La première collecte nécessite Internet. Chaque exécution atteignant la phase d’export crée un dossier horodaté dans `reports/local/monza/` avec un récapitulatif JSON, les CSV disponibles par pilote et un graphique PNG si au moins un tour est exploitable. Le code de sortie vaut 0 lorsque les quatre pilotes ont été collectés et 1 lorsque la collecte est incomplète. Les options `--cache` et `--output` permettent de changer les dossiers. Le cache par défaut se trouve dans `data/raw/fastf1/`.

L’archive de télémétrie utilisée par FastF1 nécessite un abonnement F1 TV Access ou supérieur. L’exercice graphique peut être reproduit depuis l’archive gratuite OpenF1 avec la commande suivante. Le PNG et son récapitulatif sont enregistrés dans `reports/local/monza-openf1/`. [Authentification FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/docs/api_reference/accounts_auth.rst) · [API OpenF1](https://openf1.org/docs/)

```powershell
.\.venv\Scripts\python.exe -m experiments.plot_monza_openf1
```

### Dataset des qualifications 2024

```powershell
.\.venv\Scripts\python.exe -m ai_training.preprocessing.build_qualifying_dataset
```

La première exécution remplit le cache `data/raw/qualifying-2024/` depuis OpenF1 et Jolpica F1. Ajouter `--offline` pour reconstruire à partir du cache. Le programme écrit les six Parquet et leur manifeste SHA-256 dans `data/processed/qualifying-2024/<version>/`. Il écrit `QUALITY.md`, les statistiques JSON et les figures dans `reports/local/qualifying-2024/<version>/`. La version dépend du schéma et des empreintes des réponses. La [fiche des sources](DATA_SOURCES.md) décrit les champs et leurs limites.

### Entraîner les profils neuronaux

Les quatre fichiers ONNX et le manifeste d’évaluation sont livrés dans `frontend/src/physics/models/`. Le navigateur les charge à la demande avec ONNX Runtime Web depuis le même serveur. Pour les reproduire à partir du dataset 2024 et tester la conduite utilisant les exports, lancer les commandes depuis la racine. [PyTorch](https://pytorch.org/get-started/locally/) · [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/)

```powershell
.\.venv\Scripts\python.exe -m pip install -r ai_training/requirements-neural.txt
.\.venv\Scripts\python.exe -X utf8 -m ai_training.neural.train --dataset data/processed/qualifying-2024/v1-bcda6921b388
node simulation_core/tests/reference_driver.mjs --compare frontend/src/physics/models/benchmark.json
```

Le comparatif affiche le tour lancé simulé des quatre profils sur chaque circuit. Jeddah sert à comparer les chronos à la pole 2024 et à mesurer les erreurs sur les vitesses historiques d’au moins 200 km/h.

### Conduire et voir la pluie

Choisir **Suivi 2D**, puis **Conduire au clavier**. ↑ accélère, ↓ freine, ← et → braquent et R permet de reculer. Les lignes de piste sont franchissables. Le dégagement réduit progressivement l’adhérence et ralentit la voiture. Le calque **Trajectoire optimisée** affiche la ligne utilisée par les pilotes, avec les zones de freinage prévues sur le sec en orange. Dans **Météo et pneus**, choisir **Pluie personnalisée** et une gomme **Intermédiaire** ou **Pluie** selon l’intensité. La vue **Poursuite** montre les gouttes dans la scène et la brume soulevée par les roues.

Pour reproduire la sélection de trajectoire et les tours du comparatif WebAssembly depuis la racine du dépôt.

```powershell
node simulation_core/tests/reference_driver.mjs --optimize frontend/src/physics/models/line-settings.json
node simulation_core/tests/reference_driver.mjs --compare frontend/src/physics/models/benchmark.json
```

## Livraison Web

La sortie `frontend/dist/` est autonome pour les simulations et les courbes historiques intégrées. Les rapports détaillés locaux restent facultatifs. Pour construire et tester le site depuis la racine du dépôt.

```powershell
npm.cmd ci --prefix frontend
npm.cmd run build --prefix frontend
npm.cmd --prefix frontend exec vite preview -- --host 127.0.0.1
```

Les URL relatives permettent de déposer le contenu de `dist/` dans un sous-répertoire servi en HTTP ou HTTPS. Le workflow **Version Web** vérifie le build et prépare un artefact. Une exécution manuelle sur `main` peut publier l’artefact avec GitHub Pages après sélection de **GitHub Actions** comme source de publication du dépôt. [Workflow](.github/workflows/web.yml) · [Configuration de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Documentation

- [Cahier des charges](PROJECT_SPEC.md)
- [Règles du dépôt](AGENTS.md)
- [Architecture](ARCHITECTURE.md)
- [Feuille de route](ROADMAP.md)
- [Progression et vérifications](PROGRESS.md)
- [Sources et provenance](DATA_SOURCES.md)
