# Journal de progression

## 25 novembre 2026 · Phase 0

Le socle local est vérifié. Les limitations de l’accès FastF1 et de la chaîne WebAssembly sont documentées. La phase 1 attend la validation de l’utilisateur.

### Environnement et vérifications

| Élément | Version et résultat observé |
| --- | --- |
| Windows et Git | Windows 11 25H2, build 26200. Git 2.53.0.windows.2. Dépôt local initialisé sur `main`. |
| Frontend | Node.js 24.14.0, npm 11.9.0, React 19.2.6, TypeScript 6.0.3, Vite 8.0.14 et Vitest 4.1.12. Un test réussi, compilation de production réussie, HTTP 200 et composant React monté dans Chrome. |
| C++ natif | CMake 3.22.1 et Ninja 1.10.2 du SDK Android, utilisés avec LLVM-MinGW 23.1.6 x64 installé localement dans `build/toolchain/`. Compilation et édition de liens pour Windows, un test CTest réussi. L’archive du compilateur a été vérifiée par SHA-256. |
| Python | Python 3.12.9 dans `.venv/`, avec Python 3.14.3 également détecté sur la machine. FastF1 3.9.2, Pandas 2.3.3, NumPy 2.4.6, Matplotlib 3.11.2 et Pytest 8.3.4. Trois tests réussis et `pip check` sans incohérence. |
| Emscripten | `emcc`, `emcmake` et `emsdk` introuvables dans le PATH et dans les emplacements usuels inspectés. La configuration WebAssembly est prévue en phase 4. |

### Essai des qualifications de Monza 2024

FastF1 a chargé les résultats des quatre pilotes via Jolpica F1. L’archive de télémétrie F1 a demandé une authentification et FastF1 a retourné zéro échantillon. Le script a produit le [résultat local de l’essai FastF1](reports/local/monza/20261125T103633702814Z/summary.json) et a renvoyé le code 1. L’accès documenté requiert un abonnement F1 TV Access ou supérieur. [Documentation d’authentification FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/docs/api_reference/accounts_auth.rst)

L’archive gratuite OpenF1 a fourni les mesures réelles affichées dans le [graphique de télémétrie](reports/local/monza-openf1/20261125T103632597930Z/telemetry.png). Les [URLs et fenêtres des tours](reports/local/monza-openf1/20261125T103632597930Z/summary.json) accompagnent la figure. Les quatre temps correspondent aux meilleurs temps individuels publiés par la F1 sur l’ensemble des qualifications. [Résultats officiels](https://www.formula1.com/en/results/2024/races/1244/italy/qualifying) · [Documentation OpenF1](https://openf1.org/docs/)

| Pilote | Tour OpenF1 | Temps au tour | Échantillons |
| --- | ---: | ---: | ---: |
| Max Verstappen | 11 | 79,662 s | 300 |
| Lewis Hamilton | 17 | 79,513 s | 312 |
| Charles Leclerc | 20 | 79,461 s | 315 |
| Lando Norris | 11 | 79,327 s | 306 |

### Commandes et limites

- Frontend · `npm.cmd --prefix frontend install`, `npm.cmd --prefix frontend test`, `npm.cmd --prefix frontend run build` et vérification de l’aperçu dans Chrome.
- C++ · `cmake -S simulation_core -B build/windows -G Ninja` avec le compilateur local décrit dans le README, `cmake --build build/windows`, `ctest --test-dir build/windows --output-on-failure`.
- Python · `py -3.12 -m venv .venv`, installation depuis `ai_training/requirements.txt`, `pip check`, `pytest ai_training/tests -W error::DeprecationWarning` et exécution des deux scripts Monza.
- Le bac à sable Windows a bloqué l’accès réseau, la création de certains répertoires temporaires et un processus enfant Vite. Les vérifications concernées ont réussi avec les autorisations correspondantes. Une incompatibilité de durées Pandas révélée par NumPy 2.5 a été résolue en épinglant NumPy 2.4.6.
- L’essai OpenF1 couvre une session et un tour par pilote. L’origine des temps est approximative. La complétude des autres sessions, la géométrie des circuits et les modèles relèvent des phases suivantes.

Après validation, la phase 1 commencera par un audit de la couverture historique gratuite en 2024 sur les quatre circuits, en prenant OpenF1 comme source de télémétrie candidate et les résultats Jolpica F1 comme contrôle.

### Affichage du relevé dans le navigateur

La page locale charge le dernier relevé OpenF1 qui contient le graphique et les résultats. Elle présente les chronos et les mesures des quatre pilotes, avec une ouverture du PNG en grand. Sur une installation sans relevé, elle affiche la commande pour le générer. Les deux tests Vitest et la compilation Vite ont réussi. Chrome a affiché les quatre pilotes et chargé le PNG sur `http://127.0.0.1:5173/`.

## 25 novembre 2026 · Phase 1

Les archives de qualifications OpenF1 ont été récupérées pour Verstappen, Hamilton, Leclerc et Norris sur quatre circuits. Jolpica F1 recoupe 47 tours, dont le meilleur chrono de chacun des 16 couples pilote-séance. Le cache contient 65 réponses vérifiées par empreinte. FastF1 reste disponible pour l’essai d’authentification de la phase 0. L’accès gratuit aux séries historiques de la phase 1 repose sur OpenF1.

| Circuit | Séance OpenF1 | Tours retenus | Mesures voiture | Positions reçues |
| --- | ---: | ---: | ---: | ---: |
| Monza | 9586 | 42 | 14 722 | 15 337 |
| Spa-Francorchamps | 9570 | 67 | 32 909 | 33 859 |
| Silverstone | 9554 | 60 | 22 385 | 22 846 |
| Jeddah | 9476 | 59 | 22 809 | 23 771 |
| **Total** | **4 séances** | **228** | **92 825** | **95 813** |

Aux instants des mesures voiture, on compte 257 positions observées, 91 996 interpolées et 572 manquantes. Le rapport décrit aussi 345 intervalles voiture de plus de 0,75 s et 69 fenêtres de tours retenus tronquées pour éviter un chevauchement. La distance estimée est manquante sur 46 764 lignes car son calcul s’arrête au premier intervalle non couvert. Les axes des trajectoires restent dans un repère local approximatif. Ce relevé couvre les qualifications 2024.

- [Manifeste et empreintes Parquet](data/processed/qualifying-2024/v1-bcda6921b388/manifest.json)
- [Rapport de qualité](reports/local/qualifying-2024/v1-bcda6921b388/QUALITY.md) et [statistiques détaillées](reports/local/qualifying-2024/v1-bcda6921b388/coverage.json)

### Vérifications

- `python -m ai_training.collection.qualifying_sources` a rempli le cache. Le flux d’écarts OpenF1 est réservé aux courses. La configuration a été ajustée après un HTTP 404 sur ce flux.
- `python -m ai_training.preprocessing.build_qualifying_dataset --offline` a écrit les six Parquet. Une deuxième reconstruction a donné six fichiers identiques octet pour octet. Les clés, les jointures de tours, les horodatages UTC et la limite d’interpolation ont été vérifiés à la relecture.
- Pytest · 7 tests réussis. Vitest · 2 tests réussis. La compilation Vite a réussi.
- Chrome a changé de circuit quatre fois sur le serveur local et chargé chaque PNG avec quatre chronos. Le graphique initial de télémétrie Monza reste accessible dans la même page.

La phase 2 attend la validation de l’utilisateur. Elle commencera par le choix d’une source géométrique licenciée pour Monza 2024, puis la reconstruction et la vérification du tracé.

## 25 novembre 2026 · Phase 2

L’API OpenStreetMap a fourni la relation 284565 en version 32 et les voies et nœuds actifs le 1er septembre 2024 à 12 h UTC. La reconstruction utilise 18 voies pour la piste et une pour les stands. Les requêtes Overpass initiales ont rencontré des erreurs HTTP et des délais. L’historique officiel des objets OSM a fourni les versions requises. [Provenance, licence ODbL 1.0 et méthode](data/circuits/monza/2024/README.md)

| Contrôle | Résultat |
| --- | --- |
| Longueur | 5 793,439 m contre 5 793 m publiés par la FIA, écart total de +0,439 m |
| Axe et bords | Anneaux fermés, zéro intersection interne ou entre bords, sens horaire |
| Segmentation | 1 298 segments, plus long segment de 4,991 m |
| Stands | 741,502 m, deux raccords par nœuds OSM communs à la piste |
| Approximations | Largeur constante de 11 m, positions des repères et de la grille estimées. Altitude et équipements non renseignés dans le JSON. |

Le frontend charge dès l’accueil la [définition métrique versionnée](data/circuits/monza/2024/circuit.json), puis dessine les bords, la ligne centrale, les stands et les repères dans Canvas. Le panneau historique conserve les données de qualifications.

- `python -m circuit_tools.build_monza` et une régénération vers un second fichier ont donné la même empreinte SHA-256.
- `python -m pytest ai_training/tests circuit_tools/tests -W error::DeprecationWarning` a réussi avec 12 tests. Les contrôles incluent la lecture des formats, l’orientation, les jonctions, les croisements et la reconstruction de l’artefact suivi dans Git.
- `npm.cmd --prefix frontend test` a réussi avec 2 tests. `npm.cmd --prefix frontend run build` a réussi.
- Chrome a dessiné le tracé et vérifié le zoom, le glissement, le recentrage, les calques et l’accès à l’historique. À 390 px de largeur de fenêtre, la page mesure 375 px hors barre de défilement et le canvas 341 px.

La phase 3 attend la validation de l’utilisateur. Elle utilisera la géométrie de Monza pour les premiers essais natifs de dynamique automobile en C++.

## Phase 3 · Physique C++ native

`f1_core` exécute un modèle bicycle dynamique avec traction arrière, freinage réparti, efforts latéraux saturés par essieu, appui, traînée et roulement. `SimulationEngine` publie son état et ses forces à 60 Hz. Les paramètres et les équations sont détaillés dans [PHYSICS.md](PHYSICS.md).

| Essai simulé au départ de Monza 2024 | Résultat |
| --- | ---: |
| Instantanés, état initial inclus | 601 |
| Vitesse après 6 s d’accélération | 183,80 km/h |
| Temps pour atteindre l’arrêt après la commande de frein | 2,58 s |
| Distance de freinage | 59,52 m |
| Écart maximal du centre de la voiture à l’axe estimé | 2,38 m |

La pose initiale vient de la carte partagée. La projection sur l’axe sert à analyser la trajectoire simulée après le calcul C++. [Graphique vitesse et forces](reports/local/physics-phase3/monza-straight.png) · [Trace CSV](reports/local/physics-phase3/monza-straight.csv) · [Indicateurs JSON](reports/local/physics-phase3/summary.json)

- `cmake --build build/windows` puis `ctest --test-dir build/windows --output-on-failure` ont réussi en Release. La configuration Debug avec `-Wall -Wextra -Wpedantic` a également compilé et passé les 10 tests.
- Les cas natifs couvrent l’arrêt, l’accélération, le freinage, le braquage symétrique, les forces, l’adhérence, le mouvement rectiligne sans forces, les entrées invalides et un rejeu de 120 s.
- `python -m experiments.run_monza_physics --executable build/windows/f1_scenario.exe` a vérifié la cadence de la trace et produit les trois artefacts. Un second lancement du même exécutable a reproduit le CSV et les indicateurs JSON octet pour octet. Les chiffres décrivent le véhicule générique sur sol plan.

La phase 4 réutilise ce moteur et ses instantanés dans le navigateur.

## Extension de la phase 2 · Trois cartes 2024

Spa-Francorchamps (7 004,289 m), Silverstone (5 891,044 m) et Jeddah (6 169,449 m) utilisent les versions OSM actives le jour de chaque Grand Prix. L’axe, les bords estimés et les raccords des stands ont été validés. Les stations de chronométrage sont indicatives, surtout à Jeddah où l’écart maximal entre les quatre tours atteint 126 m. Les trois bords utilisent une largeur supposée de 12 m. [Sources et méthode](data/circuits/README.md)

`python -m circuit_tools.build_monza --circuit <identifiant>` a régénéré les trois tracés hors ligne. Les 15 tests Python reconstruisent les actifs et contrôlent les géométries. Les deux tests Vitest et la compilation Vite ont réussi. Chrome a dessiné les quatre cartes et affiché leur attribution.

## Phase 4 · WebAssembly

Emscripten 4.0.23 et CMake produisent `f1_engine.mjs` et `f1_engine.wasm` dans la configuration Release. Le binaire de 28 083 octets est livré dans `frontend/src/physics/generated/`. L’interface TypeScript versionnée lit les 20 champs du tampon d’instantané. Canvas affiche la monoplace sur les quatre cartes. L’essai automatique enchaîne 360 pas d’accélération et 240 pas de freinage, et les flèches du clavier commandent la conduite manuelle. Le moteur évolue sur un plan libre jusqu’à l’ajout des colliders.

- `cmake --build build/windows` et `ctest --test-dir build/windows --output-on-failure` ont réussi. Les dix tests C++ natifs sont au vert.
- `node simulation_core/tests/wasm_parity.mjs build/windows/f1_scenario.exe` a comparé 601 instantanés sur les 18 champs exportés dans le CSV natif. L’écart absolu maximal est de 5,09 × 10⁻¹¹. L’essai vérifie aussi le rejet d’une entrée non finie, l’indépendance de deux instances, la réinitialisation et la transmission du braquage.
- `npm.cmd --prefix frontend test` a réussi avec deux tests. `npm.cmd --prefix frontend run build` a réussi. Chrome a chargé le fichier `.wasm` sur le serveur de développement et sur le build de production. Le scénario a atteint le pas 600 à l’arrêt. Pause, reprise, déplacement au clavier, réinitialisation et changement de circuit ont été vérifiés, ainsi que l’absence de débordement horizontal à 390 px.

## Phase 5 · Diagnostic 2D

Le diagnostic ajoute quatre calques à la carte existante. Le moteur C++ utilise les anneaux de bord 2024 pour calculer la première intersection de huit rayons à 120 m et le contact d’un collider circulaire de 2,5 m. Après un contact, la voiture s’arrête au dernier sous-pas sûr. Le contact et son impulsion linéaire sont publiés dans l’ABI 2. Les données des bords restent estimées. [Équations et limites du modèle](PHYSICS.md)

Le panneau affiche les composantes du moteur, les distances, la trajectoire simulée et 60 s de vitesse, de commandes et de force résultante. La pause et le pas de 1/60 s fonctionnent en essai automatique et en conduite au clavier. Le cadrage actuel reste utilisable pour observer toute la piste. Le suivi de la voiture en vue 2D de dessus figure déjà au cahier des charges.

- `ctest --test-dir build/windows --output-on-failure` et la même commande dans `build/windows-debug` ont réussi avec 11 tests chacun. Le nouveau test compare les rayons à des intersections analytiques et vérifie le franchissement, l’arrêt, l’impulsion et la remise à zéro.
- `node simulation_core/tests/wasm_parity.mjs build/windows/f1_scenario.exe` a comparé les 601 instantanés avec un écart absolu maximal de 5,09 × 10⁻¹¹ sur les champs natifs. Il a aussi vérifié l’envoi des bords, le raycast et le contact via l’ABI.
- `npm.cmd --prefix frontend test` a réussi avec deux tests et `npm.cmd --prefix frontend run build` a réussi. Chrome a vérifié en développement et en production les calques, les courbes, le pas individuel, une collision au clavier, les capteurs sur les quatre pistes et l’affichage à 390 px. L’essai de régression de la phase 4 a de nouveau atteint le pas 600 à l’arrêt à Monza.

## Phase 6 · Pilote autonome de référence

Le contrôleur à règles utilise Pure Pursuit et un PID de vitesse à 20 Hz. Une enveloppe de vitesse est calculée à partir de la courbure pour anticiper le freinage. Le navigateur affiche la progression, les chronos simulés, la vitesse cible, la projection et la cible de direction. [Algorithmes et limites du modèle](PHYSICS.md)

| Circuit | Tours validés | Temps simulés | Écart latéral maximal échantillonné | Contacts |
| --- | ---: | --- | ---: | ---: |
| Monza | 3 | 3:17,174 · 3:14,861 · 3:14,939 | 0,799 m | 0 |
| Spa-Francorchamps | 1 | 4:55,534 | 0,821 m | 0 |
| Silverstone | 1 | 4:02,919 | 0,441 m | 0 |
| Jeddah | 1 | 4:46,643 | 0,741 m | 0 |

- `node simulation_core/tests/reference_driver.mjs` a reproduit les tours avec le même binaire WebAssembly que l’application. Sur un autre départ à Monza, avec 1,95 m de décalage latéral et −0,18 rad de cap relatif à la pose nominale, le pilote est revenu à moins de 0,15 m de l’axe en moins de 5 s et a terminé son tour sans contact.
- `npm.cmd --prefix frontend test` et `npm.cmd --prefix frontend run build` ont réussi. Chrome a validé le premier chrono de Monza en développement et en production, ainsi que la pause, le pas individuel, le diagnostic et la réinitialisation. Le test du diagnostic et des collisions au clavier a été rejoué.

## Phase 7 · Imiter la télémétrie

Quatre réseaux PyTorch 8 → 32 → 16 → 3 ont été entraînés à partir de `v1-bcda6921b388`. Les partitions entières regroupent 12 755 mesures pour Monza et Silverstone en entraînement, 13 138 pour Spa en validation, et 9 287 pour Jeddah en test. Le profil et les plages de normalisation sont propres à chaque pilote. L’erreur médiane d’alignement des positions avec la carte est comprise entre 1,65 et 2,75 m. [Sélection et provenance des données](DATA_SOURCES.md)

| Profil | Erreur moyenne de vitesse à Jeddah | Erreur moyenne d’accélérateur | F1 frein actif | Tour simulé à Monza | Cibles du réseau appliquées / corrigées |
| --- | ---: | ---: | ---: | ---: | ---: |
| Verstappen | 24,28 km/h | 8,67 points | 0,780 | 3:17,821 | 585 / 3 373 |
| Hamilton | 22,96 km/h | 7,16 points | 0,773 | 3:18,436 | 623 / 3 347 |
| Leclerc | 24,27 km/h | 8,15 points | 0,722 | 3:18,088 | 567 / 3 396 |
| Norris | 23,72 km/h | 7,59 points | 0,754 | 3:18,136 | 590 / 3 374 |

La référence constante calculée sur l’entraînement donne une erreur de vitesse entre 48,01 et 51,06 km/h et une erreur d’accélérateur entre 16,91 et 18,96 points. Les métriques de Jeddah décrivent la prédiction hors simulation. Le pilote à règles conserve le braquage, calcule les commandes de pédales et encadre l’allure apprise. Les cibles et les interventions sont visibles dans l’inspecteur.

- `python -X utf8 -m ai_training.neural.train --dataset data/processed/qualifying-2024/v1-bcda6921b388` a exporté quatre modèles opset 17 d’environ 4,7 ko chacun. L’écart absolu maximal entre PyTorch et ONNX Runtime est de 1,53 × 10⁻⁵ sur les sorties et activations vérifiées.
- `node simulation_core/tests/reference_driver.mjs --neural` a vérifié la parité et les tours avec le moteur WebAssembly. Les quatre profils ont terminé Monza sans contact. Le profil Verstappen a également terminé Jeddah sans contact en 4:46,703. Les cibles du réseau sont suivies sur une partie du tour, avec correction par les règles sur les autres décisions.
- Chrome a vérifié le tour Hamilton à Monza en développement et en production, la sélection du profil, le chargement local du modèle, le signal d’échec et la relance, le pas individuel et les activations sélectionnables. Les 15 tests Python, les tests Vitest et la compilation Vite ont réussi.

## Phase 8 · Cockpit et caméras

Three.js 0.183.2 génère les pistes et une monoplace low poly. La rotation des roues et le braquage du volant et des roues avant suivent les instantanés de simulation. Le cockpit affiche la vitesse et les commandes de pédales, ainsi qu’un rapport et un régime estimés. La carte 2D de départ, le suivi 2D au-dessus de la voiture, le cockpit, la poursuite et l’aérienne partagent une seule session de simulation.

La piste 3D utilise les mêmes bords et voies de stands que la carte. Les vibreurs, zones de dégagement, barrières, tribunes et arbres sont des éléments visuels générés sur un terrain plat. Jeddah utilise un éclairage nocturne stylisé. Les collisions suivent les bords estimés du moteur. Le diagnostic projette trajectoire, rayons, forces et contacts dans les deux rendus.

- `npm.cmd --prefix frontend test` a réussi avec quatre tests, dont la géométrie des quatre pistes et le repère de la monoplace. `npm.cmd --prefix frontend run build` a réussi. Le bloc Three.js d’environ 539 ko minifiés est chargé à la première vue 3D.
- Chrome a ouvert les quatre circuits et les trois caméras 3D en développement et en production. L’essai de Monza a atteint le pas 600 à l’arrêt après des passages entre 2D et 3D. Les instantanés 3D correspondent au compteur moteur, y compris en pause et après un pas individuel.
- La conduite au clavier fonctionne dans le cockpit. En production, le profil Verstappen a continué pendant les transitions 3D–2D–3D avec son inspecteur actif. Le test a vérifié le retour accessible à la carte quand WebGL 2 est indisponible et l’absence de débordement horizontal à 390 px.

## Phase 9 · Audio dynamique

Les profils atmosphériques V8 et V10 sont synthétisés par Web Audio. Les harmoniques évoluent avec le régime estimé et la charge. Les montées de rapport et les rétrogradages modifient brièvement le régime sonore et déclenchent un bruit mécanique. Le roulement, le vent et les crissements utilisent la vitesse, les angles de dérive estimés et l’effort de freinage. Les chocs et le frottement au contact suivent les impulsions du moteur C++.

L’activation est volontaire. Le mixage permet le réglage général et l’isolement du moteur, des pneus, des contacts ou du vent. Le cockpit filtre les aigus et les vues externes atténuent le son avec la distance. Le profil et les volumes survivent à un changement de vue ou de circuit. Le son est coupé pendant la pause. [Modèle des signaux](PHYSICS.md)

- `npm.cmd --prefix frontend test` a réussi avec sept tests, dont trois pour la synthèse et les événements audio. `npm.cmd --prefix frontend run build` a réussi.
- Chrome a mesuré en développement et en production un signal moteur après le clic utilisateur, des changements de rapport pendant l’essai et un impact lors d’une conduite au clavier. Le volume zéro et la fin de l’essai coupent le signal. Le même contexte audio est utilisé après un passage entre carte et cockpit et un changement de circuit.
- Le rendu Web Audio hors ligne a produit 206,7 Hz au ralenti, puis 629,2 Hz en V8 et 786,5 Hz en V10 à 22 m/s. Le crissement est plus marqué que le roulement seul. Un choc placé à droite donne une amplitude RMS 3,7 fois plus élevée à droite qu’à gauche. La rafale de test a conservé quatre sons courts, avec un pic inférieur à 0,20 pour des échantillons bornés à ±1.
- `node simulation_core/tests/reference_driver.mjs` a reproduit les chronos de référence des quatre circuits.

## Phase 10 · Course à quatre

Le moteur C++ avance les quatre profils ONNX en un seul pas groupé. Les capteurs distinguent les autres monoplaces des bords. Le suiveur tient compte de la distance et de la vitesse de l’adversaire, peut changer de ligne lorsque l’espace le permet et garde sa ligne en défense. Les vitesses de course utilisent des écarts de rythme simulés configurés pour cette grille.

- À Monza, quatre pilotes ont franchi l’arrivée en Chrome avec huit dépassements. Norris a terminé en 201,3 s, devant Leclerc (205,8 s), Hamilton (214,9 s) et Verstappen (227,0 s).
- La caméra a suivi Norris dans la carte 2D et dans le cockpit. Le pas individuel a avancé les quatre compteurs ensemble.
- Les douze tests C++ ont réussi. Le nouveau scénario vérifie les rayons, l’impulsion entre voitures et la synchronisation. Les tests Vitest, la compilation Vite, les quatre profils neuronaux et la parité native/WebAssembly ont réussi.

## Phase 11 · Météo et pneus

Le modèle C++ équipe chaque voiture de son composé, avec température, usure, facteur d’adhérence et dérive. Une même simulation météo couvre cinq scénarios et calcule l’eau par portion. Le réglage dynamique utilise une graine. Le rejeu embarque les quatre relevés OpenF1 2024 et estime l’intensité à partir du signal binaire de pluie. Le panneau distingue les conditions moyennes de l’eau sous le véhicule suivi. [Données et limites du rejeu](DATA_SOURCES.md)

| Freinage C++ à 162 km/h | Distance simulée |
| --- | ---: |
| Sec · Medium | 51,0 m |
| Humide · Medium | 91,6 m |
| Humide · Pluie | 59,9 m |

- Les treize tests C++ couvrent le freinage, la répétabilité du scénario météo, l’eau locale, l’interpolation du relevé et l’évolution des pneus. La parité native/WebAssembly conserve un écart absolu maximal de 5,09 × 10⁻¹¹ dans le scénario de référence. Les sept tests Vitest et le build Vite ont réussi.
- Avec une pluie personnalisée et la gomme Pluie à Monza, Chrome a enregistré quatre arrivées et six dépassements en développement et sur le build de production. Norris a gagné en 229,1 s simulées. L’eau moyenne est passée d’environ 45 % à 82 %. La pause, le diagnostic, la pluie en 3D, le rejeu de Spa et l’affichage à 390 px ont été vérifiés.
- En conditions sèches avec la gomme Medium, les quatre pilotes ont terminé sur chacun des quatre circuits dans Chrome. Les courses ont compté six dépassements à Monza, huit à Spa-Francorchamps, six à Silverstone et six à Jeddah.

## Phase 12 · Stratégie et arrêts aux stands

La course conserve la grille de quatre pilotes et propose 1, 2, 3 ou 5 tours. Chaque pilote évalue son rythme et cinq changements de composé à partir de l’adhérence prévue, de l’usure, du trafic et du temps restant. La voie des stands est pilotée avec les pédales et le braquage, sous les collisions du moteur. Le panneau Stratégie affiche les hypothèses, les coûts et les événements datés.

- Sous une pluie personnalisée à 82 %, tous les pilotes sont partis en Medium, ont pris un train Pluie et ont terminé deux tours sur chacun des quatre circuits. Chaque service a duré 2,8 s simulées. Les vingt événements par course couvrent la décision, l’entrée, l’immobilisation, la remise en mouvement et la jonction.
- Les tests frontend couvrent la préférence pour les Intermédiaires sur une piste moins mouillée, les Pluie en forte averse, le renouvellement d’une gomme usée sur le sec et la prise en compte du temps restant. Les tests C++ et la parité WebAssembly couvrent le moteur physique.

## Phase 13 · Spa-Francorchamps

L’axe OSM 2024 conserve 7 004,289 m en plan. Le profil Copernicus échantillonné donne une altitude estimée de 364,3 à 466,9 m et le terrain 3D reprend une grille de 12 573 points. Le moteur applique la gravité dans la pente et la caméra suit la hauteur et le tangage de la voiture. [Données et attribution](DATA_SOURCES.md#relief-de-spa-francorchamps)

- Les quatre voitures ont terminé sur le sec en 308,5 à 341,4 s, puis avec le relevé OpenF1 en 318,9 à 352,8 s. Deux tours sous forte pluie ont donné quatre arrivées après le passage de Medium à Pluie. Aucun contact enregistré sur ces trois essais du moteur WebAssembly dans Chrome.
- L’essai C++ en roue libre sur une pente de ±17 % vérifie un écart de vitesse de ±1,64 m/s après une seconde et le maintien d’une monoplace freinée. Les tests de scène vérifient le profil fermé, la correspondance des hauteurs sur l’asphalte et l’inclinaison de la voiture.
- Chrome a vérifié le passage de la carte à la poursuite puis au cockpit en pause à 393,7 m et 12,8 % de pente. Le pas individuel a conservé le même instantané entre le moteur et le rendu.

## Phase 14 · Silverstone

Le tracé OSM 2024 se reconstruit à l’identique hors ligne. Il compte 1 421 segments sans croisement sur 5 891,044 m. La carte identifie Maggotts–Becketts–Chapel. Le mesh reprend les bords physiques de la piste et ajoute des vibreurs, des bandes vertes et des dégagements stylisés dans l’enchaînement.

- `node simulation_core/tests/reference_driver.mjs` a bouclé le tour en 242,919 s sans contact. Dans l’enchaînement, le moteur a mesuré 0,584 g vers la gauche, 0,616 g vers la droite, 4,821 kN d’effort latéral maximal des pneus et quatre inversions significatives. Le pilote de référence vise 6 m/s² en virage.
- Dans Chrome sur le build de production, le pilote autonome en pneus Medium a affiché 0,556 g vers la gauche, 0,568 g vers la droite, 4,450 kN et quatre inversions. Le passage en poursuite pendant la pause, le résultat après le tour et l’affichage à 390 px ont été vérifiés. La course de deux tours à Monza sous forte pluie a également enregistré un arrêt et une arrivée pour chacun des quatre pilotes.
- `pytest -q` a réussi avec 15 tests. Les 14 tests C++, les 12 tests Vitest, le build Vite et la parité native/WebAssembly ont réussi. Les quatre modèles ONNX ont également terminé leur scénario de référence.

## Phase 15 · Jeddah de nuit

L’axe 2024 se reconstruit à l’identique sur 6 169,449 m et 1 378 segments. Les barrières 3D suivent les bords estimés avec des raccordements visibles vers les stands. Les lampadaires sont instanciés et trois lumières locales éclairent la voiture suivie et la piste. [Origine de la géométrie](DATA_SOURCES.md#murs-et-éclairage-de-jeddah)

- Dans l’exercice sec, le rayon avant a d’abord touché une barrière, jusqu’à 12,85 m. Le pilote a ensuite détecté la voiture à 18,65 m avec un temps de rapprochement estimé de 1,82 s, freiné à 46 % et terminé le passage à gauche sans contact. La seconde voiture est restée immobile. Chrome a vérifié la transition 2D/cockpit, les deux voitures, la pause et le pas individuel.
- Le test C++ confirme l’occultation dans un angle et la détection après le virage. En WebAssembly, une commande volontairement rectiligne sur le même tracé a touché le mur au bout de 3,72 s et arrêté la monoplace. Les 14 tests C++, les 13 tests Vitest et la parité ont réussi.

## Phase 16 · Profils neuronaux et comparaison

Les quatre MLP passent à une architecture 15 → 48 → 24 → 3 et observent la courbure jusqu’à 310 m devant la voiture. Monza et Silverstone servent à l’entraînement. Spa sert à choisir les points de sauvegarde et les seuils. Les qualifications de Jeddah sont réservées au test. Sur la validation de Spa, l’erreur de vitesse baisse pour les quatre profils. Les résultats de Jeddah comparent les deux versions sur la même cohorte.

| Pilote | Erreur vitesse v1 → v2 (km/h) | Erreur accélérateur v1 → v2 (points) | F1 frein v1 → v2 | Tour solo Monza (s) | Tour solo Jeddah (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Verstappen | 24,28 → 21,50 | 8,67 → 7,67 | 0,780 → 0,816 | 197,841 | 286,606 |
| Hamilton | 22,96 → 20,38 | 7,16 → 7,03 | 0,773 → 0,808 | 197,977 | 286,566 |
| Leclerc | 24,27 → 22,60 | 8,15 → 8,84 | 0,722 → 0,742 | 197,918 | 286,647 |
| Norris | 23,72 → 21,25 | 7,59 → 8,27 | 0,754 → 0,768 | 197,818 | 286,595 |

- L’erreur moyenne de vitesse passe de 23,81 à 21,43 km/h sur Jeddah. Le score F1 de freinage progresse pour les quatre profils. L’erreur d’accélérateur augmente chez Leclerc et Norris.
- `node simulation_core/tests/reference_driver.mjs --compare frontend/src/physics/models/benchmark.json` vérifie la parité des sorties ONNX et reproduit le comparatif à voiture égale. Les huit tours ont fini sans contact. Le pilote à règles seul boucle Monza en 197,174 s et Jeddah en 286,643 s. Il corrige environ 96 % des cibles sur Jeddah. La comparaison en boucle fermée porte sur le contrôleur hybride et le renforcement individuel reste optionnel.
- L’inspecteur expose les connexions positives ou négatives, les activations, les contributions, les biais et les corrections successives. Le comparatif et l’inspecteur ont été vérifiés dans Chrome sur la version de production, dont l’affichage à 390 px. Les quatre nouveaux profils ont également terminé les courses sur le sec sur tous les circuits, puis deux tours sous forte pluie à Monza avec un arrêt chacun.
- Les 15 tests Python, les 14 tests C++, les 13 tests Vitest et le build Vite ont réussi. L’écart absolu maximal PyTorch/ONNX vaut 1,53 × 10⁻⁵. Le fichier de comparaison WebAssembly se régénère à l’octet près.

## Phase 17 · Finalisation et livraison Web

Le sandbox permet de régler et sauvegarder les conditions initiales des quatre circuits. L’animation et le calcul par lots utilisent les mêmes pas de 1/60 s. Le comparateur superpose des essais, des tours et des télémétries de véhicules distincts. Les 16 courbes observées proviennent des qualifications OpenF1 2024. Les stations s’appuient sur une projection estimée. Les exports CSV et JSON identifient les mesures simulées et conservent les valeurs manquantes.

| Scénario simulé | Résultat du préréglage |
| --- | --- |
| Monza · freinage tardif | Contact après 73,0 m et 1,50 s à partir de 255 km/h, effort maximal de 25,36 kN |
| Spa · averse | Départ sec, pluie à partir de 35 s, quatre changements de pneus suivis d’une arrivée |
| Silverstone · duel | Les deux voitures franchissent l’enchaînement sans contact en 39,30 et 40,40 s |
| Jeddah · obstacle | Détection à 18,61 m et passage à gauche sans contact |

- Le moteur WebAssembly passe de 1 321 à 321 ms de médiane pour 6 000 pas groupés à Jeddah sur cette machine, soit ×4,1. La comparaison `node simulation_core/tests/wasm_performance.mjs <module-de-la-phase-16.mjs>` utilise quatre voitures immobilisées, sept passages mesurés après échauffement et vérifie les 84 champs des instantanés. Les réglages Économie, Standard et Détaillée agissent sur le rendu 3D.
- `ctest --test-dir build/windows --output-on-failure`, `npm.cmd --prefix frontend test` et `python -m pytest -q` ont réussi avec 14, 15 et 15 tests. La parité sur 601 instantanés garde un écart maximal de 5,09 × 10⁻¹¹. Le benchmark des profils se reproduit à l’octet près.
- Le build statique a été construit avec `npm ci` depuis une copie des fichiers versionnés. Il inclut le moteur, les modèles ONNX et les courbes historiques intégrées. Le workflow GitHub Pages prépare la publication sur déclenchement manuel. Ce dépôt local ne possède aucun dépôt distant configuré.
- Chrome a ouvert la production sous `/f1-sim/`. Il a vérifié le pas et la seconde en pause, le réglage Économie, la restauration d’une configuration, le repère de comparaison, la largeur de 390 px et les téléchargements CSV et JSON. Les deux exécutions de Monza, animée et calculée par lots, ont terminé au même pas 90. L’averse de Spa a donné quatre arrêts et quatre arrivées dans la version statique.

## Réglage du pilotage et de la pluie

Le braquage au clavier varie avec la vitesse et l’adhérence. La montée progressive des pédales ménage une réserve latérale en virage. Le test WebAssembly de T1 à Jeddah atteint 59,9 km/h au minimum entre les stations 435 et 455 m, avec 0,250 rad de braquage et aucun contact. Un choc rasant contre un bord conserve une composante de vitesse tangentielle. Après un choc en manuel, Chrome a vérifié que le compteur continuait et que la touche R faisait reculer la monoplace.

L’indice d’eau varie entre zones et baisse progressivement lors de l’assèchement. L’aquaplanage estimé dépend de l’eau stagnante, de la vitesse et de la gomme. Un rendu de projections depuis les roues utilise le même instantané que la carte et les caméras 3D. Chrome a vérifié les nuages de brume à 84 km/h en poursuite, le rendu en 2D, l’absence de brume à l’arrêt ou sur le sec, et la pause.

Chaque circuit utilise une ligne estimée dans le corridor OSM 2024, visible dans les calques 2D. Les quatre profils roulent avec la même enveloppe de référence en course standard. Les changements de ligne et les distances de suivi dépendent du trafic, de la courbure et de l’eau. Chrome a vérifié quatre arrivées sans contact sur chacun des quatre circuits en un tour sur le sec. Sous pluie personnalisée à 82 %, les quatre pilotes ont terminé deux tours, chacun avec un changement de gomme et sans contact sur chaque circuit. Les préréglages du sandbox conservent le freinage tardif de Monza, les quatre arrêts de Spa, le duel sans contact à Silverstone et l’évitement de l’obstacle à gauche à Jeddah.

| Profil et circuit | Tour lancé simulé en solo, adhérence fixe | Pointe simulée en course sur le sec |
| --- | --- | --- |
| Verstappen · Monza | 1:46.547 | 314,3 km/h |
| Verstappen · Spa-Francorchamps | 2:20.850 | 307,3 km/h |
| Verstappen · Silverstone | 2:03.803 | 277,1 km/h |
| Verstappen · Jeddah | 2:04.070 | 289,0 km/h |

Le premier tour solo de Verstappen à Jeddah passe de 286,606 s à 128,878 s. Son tour lancé garde 36,598 s d’écart avec la pole de 1:27.472. Le prochain chantier de performance est de localiser cet écart par secteur et de calibrer l’appui et le freinage avec les vitesses relevées. Les bords et la ligne calculée restent des estimations à partir des cartes 2024. [Qualifications officielles de Jeddah 2024](https://www.formula1.com/en/results/2024/races/1230/saudi-arabia/qualifying)

Deux variantes d’entraînement ont surpondéré la vitesse et testé une architecture plus large. Sur Spa, la moyenne des erreurs au-dessus de 200 km/h relevés est de 25,27 km/h pour les quatre modèles précédents, 25,52 km/h pour la version surpondérée et 25,98 km/h pour la version élargie. Les poids validés ont été reproduits avec les mêmes empreintes. Le simulateur accélère grâce à la trajectoire, à l’enveloppe de vitesse et à l’arbitrage des commandes. Le manifeste publie désormais cette métrique sur les partitions, avec Jeddah réservé au test.

- `ctest --test-dir build/windows --output-on-failure`, `npm.cmd --prefix frontend test` et `python -m pytest -q -p no:cacheprovider ai_training/tests circuit_tools/tests` ont réussi avec 14, 15 et 15 tests.
- `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` a comparé 601 instantanés avec un écart absolu maximal de 5,09 × 10⁻¹¹. `node simulation_core/tests/reference_driver.mjs` vérifie le premier virage au clavier et les tours de référence. `node simulation_core/tests/reference_driver.mjs --compare frontend/src/physics/models/benchmark.json` a vérifié 40 tours autonomes, sans contact.
- `npm.cmd --prefix frontend run build` a réussi. Vite signale que le bloc 3D chargé à la demande dépasse 500 ko avant compression. Le benchmark se régénère à l’octet près. Chrome a vérifié le recul, le rendu de pluie et le comparatif de Jeddah sur la version statique `/f1-sim/`. L’archive locale `build/phase17/f1-neural-racing-web.zip` contient ce build.

## Limites franchissables et réglage du clavier

- Le moteur laisse franchir les lignes en conduite libre, en solo autonome et en course. Le centre de la voiture hors piste réduit progressivement l’adhérence et augmente le roulement. Les pilotes automatiques visent un retour sur leur ligne. Les rayons continuent de relever les bords. Les barrières restent actives dans les exercices de choc et d’évitement et le couloir des stands conserve ses limites propres.
- Le freinage au clavier monte progressivement et préserve de la capacité latérale quand la voiture tourne. Le filtre de direction conserve un braquage rapide dans les virages lents et atténue les à-coups à haute vitesse. Les différences de surface et les aides au pilotage s’inspirent de la présentation officielle de F1 25. [Gestion des surfaces dans F1 25](https://www.ea.com/games/f1/f1-25/news/f1-25-advancements-deep-dive) · [Aides au pilotage](https://www.ea.com/able/resources/f1-25)
- Le cas de référence générique franchit T1 à Jeddah à **59,9 km/h** au minimum, avec **0,262 rad** de braquage et sans sortie. Le test de freinage en ligne droite de 200 à 80 km/h donne **63,0 m** sur le sec et **95,9 m** sous une pluie personnalisée à 90 % en Medium.
- Chrome a vérifié la sortie et la réentrée au clavier à Monza sans impact ni pause et le changement de rendu des barrières entre conduite et exercice à Jeddah. En course à quatre, chaque circuit a donné quatre arrivées sans contact, sur le sec et sous pluie à 82 %. Les chronos du comparatif solo se régénèrent à l’octet près.
- `ctest --test-dir build/windows --output-on-failure` et `npm.cmd --prefix frontend test` passent avec 14 et 15 tests. `node simulation_core/tests/reference_driver.mjs` couvre freinage, braquage et tours sans sortie. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` vérifie les 601 instantanés et le franchissement en WebAssembly. `npm.cmd --prefix frontend run build` a produit la version statique locale et son archive.
- Les coefficients du dégagement sont des estimations communes aux quatre circuits. Les exports et le diagnostic exposent le facteur d’adhérence du sol et la distance du centre de la voiture au bord, plafonnée à 8 m. Le réglage de performance par secteur reste suivi séparément.

## Pluie, matières 3D et son moteur

- La pluie en 3D utilise des gouttes projetées dans l’espace autour de la caméra. Leur inclinaison varie avec la vitesse et le vent. La version 2D anime des traînées sur le Canvas. La 3D affiche un ciel couvert, un film d’eau irrégulier, un sol texturé et des feux arrière visibles sous la pluie. Les graphismes restent stylisés et les matières sont générées localement.
- Le braquage ajoute du lacet à haute vitesse et amortit sa réponse au relâchement. À 220 km/h, un appui de 0,75 s donne un écart de cap de 11,1° sur le sec et de 6,2° sous forte pluie. Le réglage précédent donnait 6,5° et 3,6°. À Jeddah, le test de T1 reste à 59,9 km/h au minimum sans sortie.
- Le son synthétise séparément l’admission et l’échappement des V8 et V10. Le rapport et la charge font varier les harmoniques et l’intensité. Les sons de passage de rapport et de lever de pied complètent le mixage. En mesure Web Audio à volume maximal et moteur seul, le niveau RMS en charge est d’environ 2,5 fois celui du ralenti. Les pointes restent sous 0,69 sur une échelle numérique de 0 à 1 dans ces essais.
- `node simulation_core/tests/reference_driver.mjs`, `npm.cmd --prefix frontend test` et `npm.cmd --prefix frontend run build` ont réussi. Chrome a montré la pluie en 2D et en 3D et activé le son après clic. Deux captures du mode pause étaient identiques sur la même image. La version statique locale et son archive ont été actualisées.

## Calibration des trajectoires et du freinage

- Le benchmark a testé 36 combinaisons par circuit, avec 36, 32, 32 et 33 candidats admissibles dans l’ordre Monza, Spa, Silverstone et Jeddah. La sélection minimise le temps du deuxième tour sur le sec dans le moteur WebAssembly. Les critères écartent les contacts, les sorties et les trajectoires trop proches du bord. `line-settings.json` conserve les paramètres de la ligne choisie. Le calque 2D affiche cette ligne et ses principales décélérations prévues sur le sec.
- Le modèle utilise l’appui simulé pour renforcer le freinage automatique à haute vitesse. Au clavier, la montée en pression plus rapide en ligne droite ramène l’essai simulé de 325 à 116 km/h à **117,2 m**, **2,05 s** et **4,38 g**. La fiche Brembo pour T1 à Jeddah donne **115 m**, **2,26 s** et **4,5 g**. L’essai simulé se déroule sur terrain plat et compare les mêmes vitesses. Les relevés OpenF1 donnent la vitesse et l’état de la pédale de frein à environ 3,7 Hz. Le tour de qualification 2024 de Verstappen à Jeddah contient une mesure à 328 km/h avant le freinage de T1 et une mesure à 112 km/h à sa fin. La vitesse maximale sur son tour est de 331 km/h dans le cache OpenF1. La FIA publie 333,1 km/h au point de mesure officiel pour l’ensemble de ses qualifications. [Brembo 2024](https://mediakit.brembo.com/component/phocadownload/category/520-inglese?download=2294%3A02-gp-arabia-saudita-jeddah-corniche-circuit) · [OpenF1](https://openf1.org/docs/) · [Vitesses FIA](https://api.fia.com/sites/default/files/2024_02_ksa_f1_q0_timing_qualifyingsessionmaximumspeeds_v01.pdf)
- Le clavier utilise davantage de l’appui disponible et amortit la dérive. Un appui de 0,75 s puis un relâchement donnent un changement de cap de **12,8° sur sec et 7,4° sous forte pluie à 220 km/h**. À **290 km/h**, le changement de cap est de **12,9° sur sec**. La dérive reste sous 0,07 rad dans ces cas d’essai. La consigne de direction est calibrée pour la monoplace générique à partir de son appui simulé.

| Tour lancé simulé de Verstappen | Précédent | Optimisé |
| --- | --- | --- |
| Monza | 1:46.547 | 1:42.436 |
| Spa-Francorchamps | 2:20.850 | 2:17.064 |
| Silverstone | 2:03.803 | 2:00.953 |
| Jeddah | 2:04.070 | 1:59.403 |

- La pole 2024 de Jeddah est de 1:27.472. Le tour lancé simulé garde 31,931 s d’écart. La trajectoire est optimale parmi les réglages testés, dans le corridor estimé et avec la monoplace générique. Les positions interpolées d’OpenF1 permettent d’analyser les secteurs. L’écart justifie de poursuivre le calibrage des courbes et de l’appui par secteur. [Qualifications FIA 2024](https://www.fia.com/events/fia-formula-one-world-championship/season-2024/saudi-arabian-grand-prix/qualifying)
- `node simulation_core/tests/reference_driver.mjs --optimize frontend/src/physics/models/line-settings.json` reproduit la sélection. `node simulation_core/tests/reference_driver.mjs --compare frontend/src/physics/models/benchmark.json` a validé 40 tours sans contact ni sortie. Chrome a validé les courses à quatre sur le sec et sous pluie à 82 % sur chaque circuit, ainsi que l’averse, le duel et l’évitement du sandbox.
- CTest et Vitest passent avec 14 et 15 tests. La parité native et WebAssembly est vérifiée sur 601 instantanés. Chrome a vérifié le calque de freinage sur le sec, le nouveau chrono de Verstappen, les gouttes et la brume en poursuite, la pause et l’activation du V8 dans le build statique. L’archive locale `build/phase17/f1-neural-racing-web.zip` a été mise à jour.

## Animation des gouttes et impacts au sol

- `rainScene.ts` fait varier la taille et la vitesse des gouttes, de 3,1 à 9,6 m/s en chute verticale. La dérive est accumulée avec le vent et les traînées changent avec la profondeur et la vitesse de la voiture. La direction du vent et la luminosité restent des paramètres visuels estimés. [Ordres de grandeur des vitesses de chute, NASA GPM](https://gpm.nasa.gov/resources/faq/how-fast-do-raindrops-fall)
- `trackMeshes.ts` affiche de courtes éclaboussures et des ondulations sur l’asphalte durant les précipitations. Le film d’eau et la brume des pneus dépendent de l’eau sur la piste. `circuitMap.ts` anime des gouttes 2D dont la longueur, la vitesse et l’opacité varient.
- `npm.cmd --prefix frontend run build`, `npm.cmd --prefix frontend test` et `node simulation_core/tests/reference_driver.mjs` réussissent. Chrome a vérifié l’averse en 2D, le rendu 3D à l’arrêt et en roulant, une évolution de l’image à chaque pas individuel et un rendu identique pendant la pause. Le scénario **Piste humide** affiche un asphalte mouillé avec zéro goutte active. Le build local `/f1-sim/` et son archive ont été actualisés.

## Contre-la-montre, styles et collisions

- Le contre-la-montre enregistre un record local par circuit, météo et gomme. Il affiche l’écart à distance égale, les temps des trois secteurs, la vitesse minimale et le premier freinage de chaque secteur. Le guide commun aux vues 2D et 3D tient compte de la vitesse, des pédales et de l’adhérence. Les repères de secteur simulés sont estimés à partir de la carte et les chronos réels viennent des passages OpenF1 de qualifications 2024. Un contact ou un écart du centre de la voiture de plus de 0,8 m au-delà du bord invalide le tour. [OpenF1](https://openf1.org/docs/)
- Les quatre profils conservent une enveloppe de vitesse commune à voiture égale. Hamilton freine plus tard et saisit des ouvertures plus courtes. Verstappen vise plus près en entrée et défend sa ligne. Leclerc tourne tôt et saisit les ouvertures. Norris adopte une direction plus progressive et prépare ses dépassements. Ces règles s’inspirent de situations observées et complètent les modèles entraînés. [Analyse du freinage](https://www.formula1.com/en/latest/article/watch-how-norris-and-perez-have-gained-and-lost-from-their-braking-styles.7w2bCBaqBDlHhe0RUVMlbi) · [Analyse de la saison 2024](https://www.formula1.com/en/latest/article/the-palmers-jolyon-palmer-picks-his-stand-out-performers-best-race-and.5Fxe0SCuENp8mFrSin4w5) · [Dépassement de Leclerc](https://www.formula1.com/en/latest/article/i-had-one-opportunity-and-i-went-for-it-leclerc-dissects-his-fight-with.64gwCFRy8j3v2wzF5xYj9X)
- À Jeddah, les tours lancés de comparaison sont de **1:59.050 à 1:59.854**, pour des pointes de **315,5 à 315,7 km/h**. Le meilleur temps reste à **31,578 s** de la pole 2024. Les 40 tours du comparatif passent sans sortie ni contact et le JSON est reproduit à l’octet. Chrome a vérifié quatre arrivées sans contact par circuit sur le sec et sous pluie à 82 %. Sous la pluie, chaque pilote a effectué un arrêt sur deux tours.
- Le moteur conserve les dégâts de l’aileron, de la suspension et du groupe moteur. Les monoplaces ont des pneus et des éléments aérodynamiques plus détaillés. À Jeddah, **Collision au clavier** permet de tester le choc contre une voiture. Le test Chrome a observé des dégâts sur les trois composants, puis leur persistance sans interruption du pas et leur remise à zéro. Les effets et la déformation visible sont estimés.
- Le plafond de gouttes 3D en qualité Standard passe de 2 450 à 3 650, avec un volume plus resserré autour de la caméra. Les vitesses de chute, l’inclinaison et la dérive sont conservées. En qualité Standard sous pluie à 62 %, Chrome observe 2 874 gouttes calculées et vérifie que leur mouvement suit le pas simulé. L’image reste stable en pause et le mode piste humide affiche zéro goutte.
- `ctest --test-dir build/windows --output-on-failure` et `npm.cmd --prefix frontend test` passent avec 14 et 15 tests. La suite Python locale passe avec 15 tests via `pytest -q -p no:cacheprovider --basetemp=.tool-tmp/pytest-driving-styles-verified ai_training/tests circuit_tools/tests`. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` compare 601 instantanés avec un écart absolu maximal de 5,09 × 10⁻¹¹. `node simulation_core/tests/reference_driver.mjs --compare .tool-tmp/styled-final.json` vérifie les tours et les secteurs simulés. Chrome a validé un tour lancé, les trois secteurs, le record après rechargement, l’aide et le fantôme dans les deux vues.
- `npm.cmd --prefix frontend run build` produit la version statique `/f1-sim/` et l’archive locale `build/phase17/f1-neural-racing-web.zip`. Vite signale que le bloc 3D chargé à la demande pèse 565 ko avant compression. La prochaine comparaison de performance peut utiliser les écarts par secteur pour cibler le calibrage de la physique et des pilotes.

## Protections et rendu des circuits 2024

- Les quatre circuits utilisent des protections physiques, séparées des lignes blanches. Les mêmes segments alimentent la carte 2D, le maillage 3D, les rayons et les contacts du moteur. À Jeddah, les murs se trouvent généralement 3,5 m au-delà des lignes, avec un dégagement élargi dans un enchaînement rapide. Les protections laissent les accès aux stands libres et les exercices historiques gardent leur couloir dédié.
- Monza ajoute du gravier aux premières chicanes et des protections aux virages. Spa combine dégagements, relief et tribune stylisée au Raidillon. Silverstone reprend les grands dégagements du complexe rapide et une silhouette stylisée inspirée du bâtiment des stands. Jeddah compte 176 mâts, des garages éclairés et des zones de lumière réparties sur le tour. Les positions du décor et des protections sont estimées à partir des axes 2024 et des références officielles. [Sources et licence](data/circuits/README.md)
- `cmake --build build/windows`, `ctest --test-dir build/windows --output-on-failure` et `npm.cmd --prefix frontend test` réussissent avec 14 tests C++ et 15 tests frontend. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` valide le passage de la ligne, le choc au-delà du dégagement et l’écart maximal de 5,09 × 10⁻¹¹ sur 601 instantanés. `node simulation_core/tests/reference_driver.mjs --compare .tool-tmp/trackside-final-benchmark.json` vérifie les 40 tours des profils et le pilote de référence.
- Les essais Chrome vérifient les quatre tracés en 2D et 3D, les projecteurs et un impact après franchissement de la ligne de chaque circuit. Huit courses ont donné quatre arrivées sans contact chacune. Sous pluie à 82 %, les quatre pilotes effectuent un changement de pneus sur les deux tours de chaque épreuve. L’obstacle du sandbox de Jeddah est contourné.
- `npm.cmd --prefix frontend run build` a produit le build statique local `/f1-sim/` et l’archive actualisée `build/phase17/f1-neural-racing-web.zip`. Vite conserve un avertissement de taille pour le bloc 3D chargé à la demande. La course contre l’IA reste l’étape suivante proposée.

## Éclairage fixe de Jeddah

- La scène combine les 176 projecteurs dans une carte d’intensité fixe avec un pas de 3 m. La chaussée, les protections, les bâtiments et les monoplaces partagent cette carte. L’intensité des projecteurs et la portée visuelle restent des estimations de rendu. La brume garde sa variation liée à la météo.
- `npm.cmd --prefix frontend test` vérifie les 176 points de lumière et la couverture d’au moins 98 % des points d’axe du circuit. Les 15 tests passent. Chrome a comparé le rendu à caméra fixe avec la monoplace déplacée de 197 m. La proportion de pixels dont une composante couleur varie de plus de trois niveaux est inférieure à 0,03 % dans la zone observée pour chacune des trois qualités.
- `npm.cmd --prefix frontend run build` produit la version statique `/f1-sim/`. Le build et son archive locale sont actualisés. Vite signale toujours la taille du bloc 3D chargé à la demande.

## Commandes de course et entraînement

- Jeddah affiche 176 halos de projecteur ancrés dans la scène, avec une taille minimale à l’écran. Sur le contrôle à caméra fixe, Chrome distingue 12 à 13 des 16 projecteurs projetés entre 135 m et 430 m selon la qualité. Déplacer la voiture de 197 m produit moins de 0,03 % de pixels différents dans la zone observée au seuil de mesure.
- Le guide de trajectoire est activable dans les vues 2D et 3D, en conduite, course, contre-la-montre, entraînement, sandbox et replay. Les repères de freinage sont dérivés de la trajectoire de référence. La caméra TV utilise des positions fixes le long du tracé.
- La course contre trois IA ajoute les demandes de changement de pneus et de réparation de l’aileron. Le passage testé à Monza remplace un train à 94,8 % d’usure et rend le contrôle avec des pneus durs à moins de 1 % d’usure. Une voiture arrêtée déclenche un drapeau jaune local. Les commandes DRS et ERS ainsi que les réglages de monoplace passent par l’ABI 11 du moteur C++.
- Le premier enchaînement de Jeddah a été parcouru en 5,62 s dans le test d’entraînement. Les 16 fantômes de qualifications 2024 sont reconstruits à partir des relevés OpenF1 alignés. Le coach estime les écarts dans les virages et la télémétrie affiche les courbes historiques. La reconstruction du tour et les emplacements des panneaux et des zones DRS restent approximatifs. Le chronométrage de référence des pilotes se reproduit à l’octet près.
- `ctest --test-dir build/windows --output-on-failure`, `npm.cmd --prefix frontend test` et `pytest -q -p no:cacheprovider ai_training/tests circuit_tools/tests` passent avec 14, 15 et 15 tests. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` compare 601 instantanés et vérifie le DRS, le déploiement et la récupération d’énergie. `node simulation_core/tests/reference_driver.mjs --compare .tool-tmp/full-game-benchmark.json` valide les 40 tours de référence. Les quatre pilotes passent tous l’arrivée dans les huit courses de contrôle. Quelques contacts subsistent sous forte pluie.
- `npm.cmd --prefix frontend run build` produit le build statique `/f1-sim/` et l’archive locale actualisée. Chrome y vérifie le guide 2D et 3D, la manette standard simulée, la caméra TV, le replay, le fantôme, l’entrée en entraînement et la prise en main de la course contre l’IA. Le tour complet de vérification à Jeddah produit 25 comparaisons de virage. Aucun contrôleur physique n’a été utilisé. Vite conserve l’avertissement de taille du bloc 3D.

## Réponse du braquage manuel

- Les flèches et le stick inscrivent la voiture plus tôt dans la courbe. Sur le sec à 120 km/h, le cap change de **3,4° après 0,2 s**, contre **2,4°** avec le réglage précédent. À 220 km/h, un appui de 0,75 s suivi d’un relâchement donne **14,1°** sur le sec et **8,3°** sous forte pluie, contre 12,8° et 7,4°.
- À 75 km/h, le même appui suivi d’un relâchement donne une dérive maximale de **0,070 rad** sur le sec et **0,055 rad** sous forte pluie. L’ancien réglage mesurait **0,310** et **0,259 rad**. À 290 km/h, la dérive du test reste sous 0,07 rad. Le test du premier virage de Jeddah passe à **59,9 km/h** au minimum et sans contact.
- `node simulation_core/tests/reference_driver.mjs` vérifie le recentrage, le contrôle de la dérive, le freinage et la progressivité d’un stick simulé. `npm.cmd --prefix frontend test` passe avec 15 tests. `npm.cmd --prefix frontend run build` actualise le build local `/f1-sim/` et son archive. L’avertissement de taille du bloc 3D reste présent.
- Chrome a vérifié sur le build statique un virage à gauche au clavier, un virage à droite avec une manette simulée et le recentrage par la télémétrie exportée. Aucun contact n’a été enregistré pendant cet essai.

## Départs, sillage et stratégie des stands

- Le moteur C++ simule la baisse de traînée et d’appui derrière une voiture et le patinage au départ. L’ABI 12 publie le sillage, la dérive avant et arrière et la fraction de patinage. Le HUD interprète ces valeurs. La radio réagit aux pénalités, au trafic, aux drapeaux, à l’usure, aux arrêts et aux différences de pluie entre zones.
- Dans les deux vues, les garages de Red Bull, Mercedes, Ferrari et McLaren partagent les positions du pilote des stands. Quatre mécaniciens par équipe se déplacent pendant le service. Leurs positions et les portiques de limitation sont estimés à partir de l’axe OSM 2024.
- `node .tool-tmp/racecraft_physics.mjs` vérifie les cinq feux, une réaction de 200 ms, une pénalité de départ de 5 s et un patinage estimé de 36 % dans cette configuration. À Monza, le passage avec limiteur atteint 77,1 km/h sans sanction. Le passage sans limiteur atteint 103,7 km/h et reçoit exactement 5 s sur le temps d’arrivée. Les deux passages remplacent le train par les pneus durs demandés. Sous forte pluie, la stratégie automatique programme un arrêt et monte les pneus pluie.
- `node .tool-tmp/tuning_races.mjs` et `node .tool-tmp/tuning_wet_races.mjs` vérifient quatre arrivées sur chacun des quatre circuits sur le sec et sous pluie à 82 %. Chaque pilote change une fois de pneus sous forte pluie. Les courses sur le sec se terminent sans contact. Les essais sous pluie enregistrent des contacts à Monza et Silverstone.
- `ctest --test-dir build/windows --output-on-failure` et `npm.cmd --prefix frontend test` passent avec 14 et 15 tests. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` compare 601 instantanés et vérifie les deux effets du sillage et le patinage. L’écart maximal natif/Wasm est de 5,09 × 10⁻¹¹. `node simulation_core/tests/reference_driver.mjs --compare .tool-tmp/racecraft-benchmark.json` valide 40 tours de référence et `node simulation_core/tests/reference_driver.mjs` confirme les repères de pilotage avant cette extension.
- `npm.cmd --prefix frontend run build` produit la [version statique locale](http://127.0.0.1:4173/f1-sim/) et l’archive `build/phase17/f1-neural-racing-web.zip`. Chrome confirme la présence des 16 mécaniciens en 3D, l’extinction des feux, la touche P, le message radio écrit et la demande d’arrêt. La synthèse vocale requiert une voix française locale et n’a pas été vérifiée à l’écoute. Vite signale toujours la taille du bloc 3D.

## Stratégie conditionnelle, chronométrage et laboratoire NEAT

- `strategyAgent.ts` et `raceSession.ts` séparent les options de pneus du motif d’un arrêt. L’IA intervient en cas de dégâts, d’usure mesurée ou prévue, de transition météo ou d’obligation réglementaire interne. La stratégie automatique du joueur est activée par défaut. Un arrêt avant l’arrivée est obligatoire à partir de trois tours pour chaque voiture. Les réglages de course appliquent des pneus sur le sec si le preset de référence à adhérence fixe était sélectionné pour un essai. Le moteur C++ répare la voiture immobilisée au box via l’ABI 13.
- Le test Chrome `node .tool-tmp/pit_decisions.mjs` vérifie dix courses et quarante arrivées. À Monza, les quatre voitures terminent deux tours secs sans arrêt et cinq tours avec un arrêt chacune pour usure prévue. Sur les quatre circuits, les courses sèches de trois tours donnent un arrêt par voiture, sans contact. À Jeddah, le freinage anticipé entre les stations 2 860 et 3 230 m règle les pertes de contrôle observées après le retour en piste. Les quatre courses de deux tours sous pluie à 82 % donnent un arrêt chacune. Des contacts subsistent dans les scénarios pluvieux de Monza et Silverstone. À Silverstone, les interventions pour dégâts sont consignées.
- `TimingTower.tsx` affiche le tour, les intervalles interpolés, les chronos, les gommes, les arrêts et les pénalités. L’interface met la vue de course au centre, le classement à gauche et les réglages défilants à droite sur ordinateur. Les scénarios expérimentaux restent accessibles sous le simulateur.
- `node .tool-tmp/neat_ui.mjs http://127.0.0.1:5174/ 80 32` exécute 80 générations de 32 candidats à Monza, graine 2024. Le meilleur parcours valide progresse de 56 m à 628 m et le meilleur génome compte deux nœuds cachés. Aucun tour complet n’est observé dans cette session. La phase suivante d’évaluation porte sur les tours complets et la généralisation entre circuits. [Algorithme et environnement](ARCHITECTURE.md#entraînement-neat)
- `ctest --test-dir build/windows --output-on-failure` passe avec 14 tests et `npm.cmd --prefix frontend test` avec 19 tests. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` conserve un écart maximal de 5,09 × 10⁻¹¹ et `node simulation_core/tests/reference_driver.mjs` confirme les repères de pilotage. La dépendance graphique 3D déclenche toujours l’avertissement de taille de Vite.
- `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et son archive. Sur la version statique, Chrome vérifie les mises en page à 1 440 et 390 pixels, les caméras, le replay, le fantôme et une course contre l’IA. Il vérifie aussi une session NEAT de dix générations, sa pause et sa reprise, ainsi que le contenu JSON exporté. Le pilote entraîné est exportable depuis le laboratoire. L’intégration de ce pilote à la grille de course reste une étape distincte.

## Chronomètre au clavier, stands animés et grille à vingt

- La grille réunit les vingt titulaires du premier Grand Prix de 2024. `roster.ts` associe chaque pilote à une des dix carrosseries procédurales et à son numéro. La course à quatre reste accessible pour comparer les quatre pilotes au modèle ONNX. Les seize autres utilisent le contrôleur à règles, avec un indicateur dans la tour de chronométrage. Les formes et les livrées sont des interprétations visuelles avec une physique commune. [Effectifs officiels](https://www.formula1.com/en/results/2024/races/1229/bahrain/starting-grid)
- En conduite libre, le chrono de session et de tour suit le pas de simulation. `ManualPit` détecte la voie des stands et prend les commandes jusqu’à la sortie. `pitCrewScene.ts` anime le préposé, les équipes de roues et d’aileron sur le temps au box. La caméra 3D se rapproche pendant le service et les couleurs des flancs de pneus suivent le composé. Le service des roues dure 2,8 s, celui avec aileron 7 s et la réparation mécanique 12 s. `node .tool-tmp/pit_scene.mjs` vérifie en 3D la dépose et la repose des roues et de l’aileron avec une voiture ayant heurté un bord à Spa.
- `node simulation_core/tests/reference_driver.mjs --optimize .tool-tmp/line-recalculated.json` compare 53 configurations par circuit. Les tours lancés du pilote de référence passent de 102,386 à 102,018 s à Monza, de 135,372 à 135,049 s à Spa, de 120,941 à 120,369 s à Silverstone et de 119,549 à 119,101 s à Jeddah. `node simulation_core/tests/reference_driver.mjs --compare .tool-tmp/roster-benchmark.json` valide les 40 tours des quatre profils et du pilote de référence, sans contact. Le comparatif intégré utilise les résultats recalculés.
- `node .tool-tmp/roster_pit.mjs` vérifie, pour chaque circuit, une entrée manuelle à 133,2 km/h, la reprise des commandes par les stands et la restitution à la sortie. La vitesse relevée trois secondes après la prise en charge et jusqu’au portique de sortie reste sous 80 km/h. La série vérifie aussi vingt arrivées sans contact sur un tour sec sur chaque circuit.
- `node .tool-tmp/full_grid_stops.mjs` vérifie vingt arrivées et un arrêt par voiture sur trois tours secs sur chaque circuit, ainsi que sur deux tours de forte pluie à Monza et Jeddah. Deux contacts sont relevés sur trois tours à Monza. La première série de pluie à Jeddah révélait des contacts répétés dans un enchaînement. Après ajout de la marge de freinage, `node .tool-tmp/jeddah20wet.mjs` reproduit les vingt arrivées et les arrêts sans contact.
- `ctest --test-dir build/windows --output-on-failure` et `npm.cmd --prefix frontend test` valident 14 tests natifs et 19 frontend. `node simulation_core/tests/wasm_parity.mjs .\build\windows\f1_scenario.exe` compare 601 instantanés, puis contrôle le pas et la météo avec vingt voitures. L’écart absolu maximal natif/Wasm est de 5,09 × 10⁻¹¹.
- `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive de la phase 17. `node .tool-tmp/roster_release.mjs` vérifie la Williams de Sargeant, le chrono au clavier et son gel en pause, puis vingt voitures 3D avec la Mercedes W15 sélectionnée. Le test NEAT de dix générations et l’export JSON passent aussi sur la version statique. Vite conserve l’avertissement de taille du bloc 3D.

## Lisibilité du chrono en caméra TV

- `CircuitView.tsx` regroupe la caméra, l’unique indicateur de vitesse et le chrono. Les styles placent les alertes à gauche et les mesures du cockpit en bas. `node .tool-tmp/viewport_hud.mjs` vérifie l’absence de chevauchement en caméra TV à 1 440 et 390 px, ainsi que le cockpit et le suivi 2D sur la version statique. `npm.cmd --prefix frontend test` passe avec 19 tests et `npm.cmd --prefix frontend run build` actualise la version locale et son archive.

## Réalisation TV de la course à vingt

- `raceDirector.ts` alterne les plans entre les pilotes. Les dépassements détectés et les contacts significatifs priment sur la rotation. La réalisation réserve aussi des plans aux duels serrés, aux arrêts aux stands et à l’arrivée. `CameraManager.ts` cadre deux voitures proches, et le bandeau indique les pilotes et le motif du plan. Le clic dans le classement verrouille le suivi. **Réalisation auto** réactive la rotation.
- `node .tool-tmp/tv_director_race.mjs` vérifie que chacun des vingt pilotes a été le sujet principal d’au moins un plan dans trois courses de contrôle à Monza, Spa-Francorchamps et Jeddah. La caméra suit des duels et des arrêts à Spa. Les trois courses de contrôle ne produisent aucun dépassement. Un scénario provoqué dans le moteur vérifie la détection du dépassement de Verstappen par Hamilton et la sélection des deux pilotes par la caméra.
- `npm.cmd --prefix frontend test` passe avec 22 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et son archive. Sur la version statique, `node .tool-tmp/tv_director_ui.mjs http://127.0.0.1:4173/f1-sim/` confirme les changements de pilote et le cadrage à deux en 3D, puis le suivi de Hülkenberg verrouillé depuis le classement et la reprise de la rotation.

## Peloton et dépassements en course à vingt

- `raceTactics.ts` raccourcit le suivi sur piste sèche, rétablit une marge au freinage et sur le mouillé, et réserve une voie de dépassement si sa largeur et son dégagement le permettent. Le contrôleur peut utiliser le DRS pour revenir au contact et l’ERS pour dépasser. `referenceDriver.ts` applique la consigne de trafic après adaptation de l’allure libre à l’adhérence et permet la relance après l’arrêt temporaire d’une file. Les quatre premiers rangs de départ sont ordonnés avec leurs tours de qualifications OpenF1 2024 archivés. Les seize autres rangs suivent l’ordre simulé du projet.
- `node .tool-tmp/competitive_grid.mjs` simule un tour sec à vingt sur chaque tracé. Les vingt voitures finissent à chaque fois, sans contact. L’écart entre la première et la deuxième place diminue de 33 à 40 % selon le circuit. Norris gagne à Monza, Hamilton à Silverstone et Verstappen à Spa et Jeddah.

| Circuit | Écart du deuxième avant → après | Écart du dernier avant → après | Dépassements proches observés |
| --- | ---: | ---: | ---: |
| Monza | 2,32 → 1,38 s | 37,13 → 23,61 s | 6 |
| Spa-Francorchamps | 2,79 → 1,88 s | 42,24 → 26,79 s | 0 |
| Silverstone | 2,52 → 1,67 s | 37,95 → 22,54 s | 0 |
| Jeddah | 2,52 → 1,57 s | 37,30 → 22,90 s | 0 |

- `node .tool-tmp/competitive_grid_long.mjs` confirme vingt arrivées et un arrêt par voiture sur trois tours secs sur chaque circuit et sur deux tours sous forte pluie à Monza et Jeddah. Les quatre courses sèches et la course mouillée à Jeddah se terminent sans contact. Sous forte pluie à Monza, plusieurs voitures se touchent dans une file après les arrêts. Les dépassements restent rares hors du départ de Monza dans cette série.
- `npm.cmd --prefix frontend test` valide 24 tests. `npm.cmd --prefix frontend run build` compile le site et actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive `build/phase17/f1-neural-racing-web.zip`. L’essai du navigateur et la compilation Vite requièrent l’autorisation de créer les processus enfants sous Windows.
- `node .tool-tmp/competitive_grid_ui.mjs http://127.0.0.1:4173/f1-sim/` confirme que la caméra TV cadre le dépassement de Sargeant par Tsunoda, diffuse huit pilotes pendant la vérification et reprend automatiquement la rotation après un suivi manuel.

## Durée des plans de la caméra TV

- `raceDirector.ts` maintient chaque pilote suivi automatiquement au moins 3 s simulées en course. La rotation normale intervient après 4,5 s et un plan d’action peut rester à l’écran 5,5 s avant la rotation. `CameraManager.ts` conserve un angle de piste au moins 2 s simulées pour une même voiture. Le choix manuel dans le classement prend effet immédiatement. À vitesse accélérée, ces durées sont plus courtes à l’écran.
- `npm.cmd --prefix frontend test` valide 25 tests, dont la temporisation d’un dépassement et la durée minimale d’un angle de piste. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive de la phase 17. L’avertissement Vite sur la taille du bloc 3D subsiste.
- Sur la version statique, `node .tool-tmp/competitive_grid_ui.mjs http://127.0.0.1:4173/f1-sim/` retrouve le dépassement de Sargeant par Tsunoda, le suivi manuel et la reprise automatique.

## Stratégie par constructeur et courses longues

- `teamStrategy.ts` définit dix profils de simulation. Une graine tirée au lancement nuance la fenêtre d’arrêt et le risque de chaque équipe, puis départage les deux pilotes. Elle est enregistrée dans l’export JSON de télémétrie. `strategyAgent.ts` compare les composés et les coûts estimés d’un ou deux arrêts. Le panneau **Diagnostic** affiche le tour visé, le composé, l’attente estimée au box et le journal des arrêts par tour.
- `raceSession.ts`, `pitLane.ts` et `raceTactics.ts` tiennent compte des équipiers qui partagent un box et des voitures qui entrent ou sortent au milieu du trafic. À Monza, le point d’attente se trouve avant la convergence physique des trajectoires. La durée disponible dans **Contrôle de course** va de 1 à 20 tours.
- `node .tool-tmp/team_races_debug.mjs .tool-tmp/team_monza.json` vérifie trois courses à vingt. Au sec sur trois tours, les premiers arrêts se répartissent entre les tours 1 et 2 avec les deux graines de stratégie testées. Les deux courses donnent vingt arrivées sans contact. Verstappen s’arrête au tour 1 avec la graine 2024 et au tour 2 avec la graine 17.
- Dans la course de quatre tours à Monza avec pluie évolutive, vingt pilotes terminent et quatorze font deux arrêts. Verstappen monte les intermédiaires au tour 1, puis les pneus pluie au tour 2. Des concurrents passent directement aux pneus pluie. Le journal signale huit décisions avec un box partagé. Quelques contacts entre voitures subsistent sous cette averse.
- Dans les essais secs sur les autres tracés, vingt voitures terminent à Spa en cinq tours, à Silverstone en dix tours et à Jeddah en trois tours. À Spa, six voitures font deux arrêts et quelques contacts subsistent. À Silverstone, les vingt voitures font deux arrêts sans contact. À Jeddah, les premiers arrêts sont répartis entre les tours 1 et 2, sans contact.
- `node .tool-tmp/team_races_debug.mjs .tool-tmp/team_long.json` vérifie une arrivée des vingt voitures sur vingt tours secs à Silverstone. Chaque pilote passe cinq ou six fois aux stands avec le modèle d’usure actuel. Des contacts répétés subsistent dans le trafic de sortie.
- `npm.cmd --prefix frontend test` valide 28 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive de la phase 17. Vite signale la taille du bloc 3D.
- `node .tool-tmp/team_ui.mjs` vérifie dans Chrome les vingt choix de durée, le démarrage d’une course à vingt voitures sur vingt tours et l’affichage de la comparaison stratégique dans **Diagnostic**.

## Stabilité de la pluie et gestion des pneus

- `node .tool-tmp/rain_crash_ui.mjs` reproduit le plantage en caméra TV avec vingt voitures sur piste humide. `wheelSprayScene.ts` dimensionne les tampons de projections pour la grille entière. Le test de rendu vérifie les vingt voitures et le retour à une scène sans projections.
- **Météo et pneus** propose **Stratégie automatique** par défaut et **Choisir mes pneus**. `WeatherSession` sélectionne automatiquement le train à partir de l’eau et de la pluie simulées dans la zone de départ. La course contre l’IA propose de changer de mode en cours de session. En manuel, le joueur demande l’arrêt et choisit le composé. La règle d’un arrêt à partir de trois tours s’applique toujours au classement.
- `node .tool-tmp/rain_tyres_ui.mjs` teste la piste humide, la pluie personnalisée, la pluie évolutive et la météo historique en caméra TV avec vingt voitures sur la version statique. Les deux averses affichent 960 particules de projection en qualité basse. Chrome relève zéro erreur et valide le départ en pneus durs en mode manuel ainsi que le retour au mode automatique.
- `node .tool-tmp/tyre_pit_modes.mjs` valide la pose des intermédiaires demandés manuellement sur un train usé et l’arrêt automatique qui choisit les Medium dans les mêmes conditions sèches. Le choix manuel reste disponible au tour de l’arrêt obligatoire.
- `npm.cmd --prefix frontend test` valide 30 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive statique. Vite signale la taille du bloc 3D.

## Circulation devant les boxes

- `pitLane.ts` sépare la voie de circulation et les dix emplacements latéraux. `raceSession.ts` utilise la position latérale pour le suivi et la priorité au moment de quitter un box. Un équipier peut attendre dans l’alignement de son box. `pitService.ts` utilise la même trajectoire en conduite libre. La carte et la scène 3D dessinent les emplacements sur la surface partagée.
- `node .tool-tmp/pit_bays.mjs`, `node .tool-tmp/pit_bays_adjacent.mjs` et `node .tool-tmp/pit_bays_third.mjs` vérifient le passage de Pérez pendant le service de Leclerc, deux boxes voisins et une Ferrari qui attend derrière son équipier pendant que Pérez passe. Sur chacun des quatre circuits, les passages se terminent sans contact. Un essai sous la pluie vérifie aussi que la voiture en service attend le passage de Pérez avant de quitter son box.
- `node .tool-tmp/roster_pit.mjs` valide l’entrée au clavier, le changement de pneus et le retour en piste sur les quatre tracés. La vitesse dans la zone après prise en charge reste sous 80 km/h. `node .tool-tmp/pit_scene.mjs` vérifie à Spa la caméra des stands et les animations de dépose et repose des roues et de l’aileron.
- `node .tool-tmp/team_races_debug.mjs .tool-tmp/pit_grid.json` vérifie vingt arrivées avec un arrêt par pilote sur trois tours secs sur chaque tracé. Un contact survient en piste à Monza et un autre au raccord de sortie à Spa. Avec `.tool-tmp/pit_rain.json`, les vingt pilotes terminent les deux courses pluvieuses à Monza et Jeddah, sans contact.
- `npm.cmd --prefix frontend test` valide 31 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive statique. Vite conserve son avertissement sur la taille du bloc 3D.

## Réinsertion en sortie des stands

- `pitLane.ts` prolonge le raccord de 30 m et ajoute jusqu’à 1,8 m de largeur du côté des stands. La surface est commune au moteur et aux vues. Le limiteur reste actif jusqu’au portique de sortie. `pitMerge.ts` et `raceSession.ts` ajustent l’allure pour rejoindre un créneau, avec freinage lorsque le passage est fermé. Le suivi du trafic en piste tient compte de la voiture qui se réinsère.
- `node .tool-tmp/rolling_merge_line.mjs` vérifie une réinsertion sous trafic sur chaque circuit. À Spa, Silverstone et Jeddah, la voiture s’insère en roulant entre deux voitures. À Monza, le créneau initial plus court conduit à passer derrière la deuxième voiture. Les quatre reprises se terminent sans contact. `node .tool-tmp/rolling_merge.mjs` part d’un trafic placé sur l’axe, dont un créneau fermé à Spa qui impose un arrêt bref.
- `node .tool-tmp/roster_pit.mjs` valide les arrêts au clavier, le retour en piste et une vitesse sous 80 km/h dans la zone limitée après prise en charge. Les essais à vingt avec `team_races_debug.mjs` donnent vingt arrivées sur chaque circuit sur trois tours secs et sous la pluie à Monza et Jeddah. Un contact est relevé en piste à Spa, après la sortie.
- `npm.cmd --prefix frontend test` valide 34 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive statique. Vite signale la taille des blocs d’entrée et de rendu 3D.

## Vues et télémétrie de l’entraînement NEAT

- Le laboratoire montre les instantanés du moteur en carte 2D, en suivi 2D, en poursuite 3D et en vue aérienne 3D. Il affiche la vitesse, le temps simulé, la distance valide, le braquage, les pédales et les huit capteurs du candidat affiché. Le bilan présente les motifs de fin, le nombre de tours, le score et les connexions actives du meilleur réseau.
- La relecture du meilleur essai utilise des instantanés enregistrés à 10 Hz en temps simulé, ainsi que les états de départ et de fin. Elle permet la lecture, la pause et le déplacement manuel dans l’essai. En direct, les images publiées sont espacées pour laisser le calcul avancer, ce qui peut faire passer des candidats rapides entre deux images. La 3D propose la carte si WebGL est indisponible.
- `node .tool-tmp/neat_views_ui.mjs http://127.0.0.1:4173/f1-sim/` valide sous Chrome le gel du même instantané en 2D et 3D, la relecture, le changement de caméra, les capteurs et la mise en page mobile. `node .tool-tmp/neat_reference.mjs http://127.0.0.1:4173/f1-sim/ 10 16` confirme sur Monza que le génome, le score de 627,4538909140427, la trace exportée et les distances par génération restent identiques à graine égale avant et après l’ajout des vues.
- `node .tool-tmp/neat_views_spa.mjs http://127.0.0.1:4173/f1-sim/` confirme aussi la pause, le changement de caméra et la relecture sur le relief de Spa-Francorchamps. Le meilleur essai atteint 353 m sur dix générations de seize candidats avec la graine 2024.
- `npm.cmd --prefix frontend test` réussit ses 34 tests. `npm.cmd --prefix frontend run build` réussit. Le site local et l’archive de la phase 17 ont été actualisés. Vite conserve son avertissement sur la taille des blocs d’entrée et 3D.

## Diagnostic NEAT et objectif de tour complet

- **Diagnostic** affiche les forces du moteur, les huit rayons, les contacts et les graphiques pour l’instantané suivi en 2D et en 3D ou en relecture. Le compteur et le réglage des générations sont retirés de l’interface. Le bilan cumule les motifs de fin et l’affichage conserve la médiane de la dernière population évaluée.
- Chaque candidat roule seul dans les mêmes conditions. Les scores servent à la sélection avant l’évolution de la population. Le premier tour complet sans collision selon les limites d’évaluation existantes déclenche l’arrêt automatique et devient le résultat exportable. Le calcul peut être suspendu ou arrêté manuellement.
- `node .tool-tmp/neat_diagnostic_ui.mjs http://127.0.0.1:4173/f1-sim/` vérifie dans Chrome les forces, les huit rayons, les calques, la pause 2D et 3D, l’arrêt manuel, la relecture et la mise en page mobile. La session de Monza reste en cours après 2 416 essais, au-delà de l’ancienne limite de 2 400 pour une population de seize.
- `node .tool-tmp/neat_until_lap.mjs` valide dans le worker WebAssembly réel l’arrêt au premier tour complet sur une boucle de test de 345,58 m. Le résultat de 14,662 s sans collision correspond au candidat affiché et à sa relecture. L’essai par l’interface statique vérifie aussi l’état **Tour validé** et le génome du candidat dans l’export JSON de schéma 2. La boucle sert uniquement à la vérification.
- `node .tool-tmp/neat_until_lap.mjs http://127.0.0.1:5174/ 250` relève 627,83 m comme meilleur parcours sur Monza avec la graine 2024 et une population de 32 après 2 240 essais en 28 s réelles. Aucun tour complet n’est observé sur Monza dans ce délai. La durée de convergence dépend du circuit et de la graine.
- `npm.cmd --prefix frontend test` valide 34 tests. `npm.cmd --prefix frontend run build` actualise [le simulateur local](http://127.0.0.1:4173/f1-sim/) et l’archive statique. Vite conserve son avertissement sur la taille des blocs d’entrée et 3D.

## Stands au clavier et calendrier complet de 2024

- La conduite libre et la course contre l’IA utilisent le même limiteur d’approche. Les pédales freinent dès l’engagement du couloir, avec direction au clavier jusqu’à la prise en charge. En ligne droite, la voiture atteint environ 77 km/h avant de ralentir vers le box. Le joueur retrouve ses commandes 20 m après le dernier garage et le moteur conserve le couloir physique jusqu’au raccord.
- Le sélecteur propose les 24 tracés de 2024 et charge leurs fichiers à la demande. Les vingt voies des stands ajoutées proviennent d’OSM, avec des raccords et dix emplacements estimés. Cinq axes utilisent le GeoJSON de Bacinger. Suzuka utilise l’union des rubans au croisement projeté. Les largeurs, les secteurs et les équipements sont estimés. Les vingt nouveaux tracés ont un relief plat et les relevés historiques restent indisponibles. [Fiche des circuits et des licences](data/circuits/README.md)
- `node .tool-tmp/calendar_sim.mjs` valide un tour sans contact ni sortie pour le pilote à règles, un départ de vingt monoplaces, la présence de dix boxes et l’initialisation du scénario sur chacun des 24 circuits. `node .tool-tmp/keyboard_pit.mjs` valide sur chacun la prise en charge, le service et la restitution de l’accélérateur. Dans cet essai, accélérer à fond dès la restitution provoque encore des contacts dans certains raccords serrés.
- `node .tool-tmp/race_keyboard_pit.mjs` vérifie sur Monza, Bahreïn, Monaco et Las Vegas la demande d’une gomme Dure, la mise en service après l’entrée manuelle puis l’accélérateur rendu avant le raccord, sans nouvelle pénalité après la restitution.
- `node .tool-tmp/calendar_team_races.mjs .tool-tmp/calendar_team_cases.json` teste deux courses autonomes sèches de trois tours à Bahreïn et Monaco. Les vingt pilotes terminent et effectuent un arrêt sur chaque tracé. Aucun contact n’est enregistré.
- `npm.cmd --prefix frontend test` réussit 35 tests. CTest réussit 14 tests. Les 8 tests Python de `circuit_tools/tests` passent. `node simulation_core/tests/wasm_parity.mjs build/windows/f1_scenario.exe` compare 601 instantanés sur 18 champs. `npm.cmd --prefix frontend run build` réussit avec l’avertissement de taille déjà connu.
- `.\.venv\Scripts\python.exe -m circuit_tools.build_calendar` reproduit les vingt fiches à l’octet près. Les empreintes des quatre premiers tracés restent identiques.
- `node .tool-tmp/calendar_ui.mjs http://127.0.0.1:4173/f1-sim/` ouvre les 24 circuits dans Chrome, vérifie WebGL et retrouve le laboratoire NEAT. [Version statique locale](http://127.0.0.1:4173/f1-sim/)

## Environnements 2024, départ solo et qualification

- `circuitEnvironment.ts` et `environmentScene.ts` ajoutent 24 profils de décor et des repères partagés par les vues. Monaco montre les façades, les quais cartographiés, des yachts et le tunnel Louis-II. Les groupes de végétation sont retirés de son décor. `node .tool-tmp/monaco_tunnel_ui.mjs` vérifie l’entrée et l’intérieur de la galerie au cockpit, la sortie en vue aérienne et le masquage des gouttes dans le tunnel. [Provenance et approximations](data/circuits/README.md#décors-et-repères-visuels)
- `startingLights.ts` donne les feux au HUD et au portique 3D. Une conduite solo au clavier maintient la voiture au frein avant l’extinction. Le chrono part à zéro au départ. Le sélecteur **Pilote au clavier** choisit la monoplace utilisée en solo ou dans la course à vingt.
- `qualifyingSession.ts` simule un tour lancé par pilote et transmet le classement au placement des vingt voitures. Un pilote sans chrono part derrière les temps valides. La qualification reste annulable. La course démarre à la commande **Lancer la course**.
- `node .tool-tmp/solo_qualifying_ui.mjs http://127.0.0.1:4173/f1-sim/` vérifie dans Chrome l’immobilité de la voiture au feu rouge avec l’accélérateur maintenu, puis le démarrage du chrono à l’extinction. L’essai de Monza valide vingt chronos, la grille dans le même ordre, la douzième place d’Alonso, les commandes au clavier et l’affichage des vingt voitures en 3D. Il valide aussi l’annulation du mode spectateur et la largeur de 390 px. `node .tool-tmp/calendar_ui.mjs http://127.0.0.1:4173/f1-sim/` charge de nouveau les 24 circuits.
- `npm.cmd --prefix frontend test` réussit les 38 tests. `npm.cmd --prefix frontend run build` produit la version et l’archive statiques avec l’avertissement de taille habituel. [Version statique locale](http://127.0.0.1:4173/f1-sim/)

## Dégagement de la chaussée à Spa

- `terrain.ts` ajuste les triangles voisins à partir de la surface réellement dessinée dans `trackMeshes.ts`. La scène 3D réutilise une seule construction de cette surface pour le terrain et la chaussée, avec leurs altitudes respectives.
- `node .tool-tmp/spa_surface_clearance.mjs --verify` mesure le dégagement sur tout le tour. Avant correction, le terrain dépasse localement l’asphalte de 3,78 m à Blanchimont. Après correction, l’essai relève environ 19 cm de marge au minimum sous l’asphalte principal et 16 cm sous les stands et les accotements.
- `node .tool-tmp/spa_surface_views.mjs` contrôle le cockpit à Blanchimont, la poursuite au Raidillon et la vue aérienne aux stands. `npm.cmd --prefix frontend test` réussit les 39 tests, dont la vérification de séparation du relief et de la chaussée sur tout le tracé.
- `npm.cmd --prefix frontend run build` actualise la version statique et l’archive. `node .tool-tmp/spa_release_ui.mjs` ouvre Spa depuis le sélecteur et vérifie le rendu du relief en cockpit pendant la simulation. [Version statique locale](http://127.0.0.1:4173/f1-sim/)

## Reconstruction du maillage 3D de Spa

- `terrain.ts`, `surfaceSampler.ts` et `trackMeshes.ts` affinent le terrain de 28 à 14 m, lissent les normales de l’asphalte et raccordent la voie des stands au niveau de la piste. Les lignes et les vibreurs s’interrompent à la jonction. La grille affinée reste une interpolation du relief de la phase 13. Les altitudes utilisées par le moteur ainsi que le tracé 2024 conservent leurs données de référence.
- `trackSurroundings.ts` supprime les boucles détectées sur les glissières de La Source et de la chicane. Les deux vues et le moteur partagent les segments corrigés. `scenery.ts` et `environmentScene.ts` ancrent les tribunes dans le relief. Les repères de freinage et les panneaux de vitesse des stands rejoignent les bas-côtés.
- `npm.cmd --prefix frontend test` réussit 41 tests, dont les raccords des stands, les normales de l’asphalte et l’absence de croisement des glissières sur tout le tracé. `node .tool-tmp/spa_surface_clearance.mjs --verify` observe zéro intersection dans ses échantillons et un dégagement minimal d’environ 16 cm sous les surfaces.
- `node .tool-tmp/spa_mesh_review.mjs` capture La Source, Eau Rouge, le Raidillon, Les Combes, Bruxelles, Blanchimont, les garages et les accès aux stands dans les trois vues 3D principales.
- `node .tool-tmp/calendar_sim.mjs spa` termine un tour autonome de contrôle en 2 min 19,105 s, sans sortie ni collision, puis charge la grille de vingt voitures et les dix boxes. Ce temps est simulé.
- `npm.cmd --prefix frontend run build` actualise le site local et l’archive de la phase 17. L’avertissement Vite sur la taille des blocs subsiste. `node .tool-tmp/spa_release_ui.mjs` vérifie le pilotage autonome sur le sec en cockpit et sous la pluie en poursuite sans erreur du navigateur. [Version statique locale](http://127.0.0.1:4173/f1-sim/)

## Entrée des stands de Spa

- `pitEntryMarking.ts` place quatre flèches et une ligne de séparation en pointillés le long de la bifurcation à droite, en approchant de la dernière chicane. `circuitMap.ts` partage le marquage en vue rapprochée. `trackMeshes.ts` pose la peinture sur les surfaces et retire les portions de dégagement qui recouvraient le raccord. `pitCrewScene.ts` ajoute le panneau directionnel **STANDS** au-dessus du panneau de vitesse. Le marquage est une aide visuelle propre au simulateur.
- `npm.cmd --prefix frontend test` valide 42 tests, dont la présence du marquage avant la bifurcation et sa hauteur sur l’asphalte. `node .tool-tmp/spa_pit_entry_review.mjs final` compare le cockpit sec et mouillé, la poursuite à l’entrée, la vue aérienne et la carte rapprochée. `node .tool-tmp/spa_surface_clearance.mjs --verify` retrouve une marge minimale d’environ 16 cm entre le terrain et les surfaces.
- `node .tool-tmp/keyboard_pit.mjs spa` confirme un roulage à 77,1 km/h dans la voie des stands, le changement de pneus et la restitution des commandes 20,2 m après le dernier box. Le scénario à accélérateur maintenu relève encore des dégâts avant la fin du passage. La correction porte sur le rendu de l’entrée.
- `npm.cmd --prefix frontend run build` met à jour le site statique et l’archive. [Version statique locale](http://127.0.0.1:4173/f1-sim/)

## Bande-annonce du simulateur

- `node .tool-tmp/trailer-capture.mjs` enregistre les séquences dans Chrome avec le moteur WebAssembly et les vues du jeu. Le montage montre la grille à vingt de Monza, le Raidillon, Monaco, Silverstone, les stands de Spa, la pluie et l’éclairage de Jeddah ainsi qu’une session réelle du laboratoire NEAT. Les séquences de pilotage avancent de deux pas physiques par image. La session NEAT est condensée au montage.
- `.venv/Scripts/python.exe .tool-tmp/trailer-edit.py` compose les titres en français et mélange les sons du moteur Web Audio du simulateur, recréés depuis les instantanés capturés, avec une musique électronique originale. Les plans sont capturés en 1280 × 720 et intégrés avec les titres dans un export 1920 × 1080 à 30 images/s.
- `ffprobe` relève 44,5 s, 1 335 images H.264 et une piste AAC stéréo à 48 kHz. `ffmpeg -xerror` décode les deux pistes jusqu’à la fin. Le niveau de crête mesuré est de −2,5 dBFS. `node .tool-tmp/trailer-playback.mjs` ouvre l’export dans Chrome, vérifie sa définition et atteint la fin après un saut de lecture. Ouvrir le MP4 avec le navigateur ou le lecteur vidéo du système. [Bande-annonce](build/trailer/f1-neural-racing-trailer.mp4)

## Présentation complète du simulateur

- `node .tool-tmp/presentation-logo.mjs` prépare le logo F1. Le montage l’agrandit sur un décor rouge et noir original, puis introduit le projet indépendant. L’ouverture s’appuie sur la description du zoom et l’aperçu public du générique 2026. La vidéo présente des monoplaces et des écrans du jeu. [Générique de référence](https://www.youtube.com/watch?v=Sks_fMr2Yss) · [Logo F1](https://www.formula1.com/etc/designs/fom-website/images/f1_logo.svg)
- `node .tool-tmp/presentation-capture.mjs` enregistre les vues du diagnostic et l’interface. À 0:48, le chapitre montre les efforts en 3D à Spa, le freinage et les forces latérales en suivi 2D à Monza, puis huit rayons de perception, les mesures et les courbes. Les forces et les distances proviennent des instantanés simulés, sur les géométries existantes.
- `.venv/Scripts/python.exe .tool-tmp/presentation-edit.py` assemble les captures et les cartons, applique une voix de synthèse française générée localement et crée une musique originale. Le MP4 comprend une piste de sous-titres française sélectionnable et huit chapitres. Les vues de jeu sont capturées en 720p à 20 ou 30 images/s avant l’export 1080p. [Voix Piper SIWIS](https://huggingface.co/rhasspy/piper-voices/blob/main/fr/fr_FR/siwis/medium/MODEL_CARD)
- `ffprobe` confirme 121,5 s, 3 645 images H.264 à 30 images/s, l’audio AAC stéréo et les huit chapitres. `ffmpeg -xerror` décode la vidéo et l’audio jusqu’à la fin. Le niveau de crête mesuré est de −1,3 dBFS. `node .tool-tmp/presentation-playback.mjs` vérifie l’ouverture, le saut au chapitre du diagnostic et la fin de la lecture dans Chrome. [Vidéo de présentation](build/presentation/f1-neural-racing-presentation.mp4)

## Variante commentée de la présentation

- `.venv/Scripts/python.exe .tool-tmp/commentary-edit.py base`, puis `convert` et `mux`, produisent une nouvelle narration française. Le texte prend un ton de direct sur le départ, les changements d’adhérence et l’arrêt aux stands. Le diagnostic garde des explications distinctes pour les forces et les capteurs.
- La diction est synthétisée avec Piper Tom. OpenVoice V2 adapte le timbre avec des extraits du commentaire de David Croft. Le résultat est une interprétation synthétique. Les métadonnées l’identifient comme telle. [Référence audio](https://www.youtube.com/watch?v=MTe12fH2xtQ) · [Piper Tom](https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/tom/medium) · [OpenVoice V2](https://huggingface.co/myshell-ai/OpenVoiceV2)
- La comparaison SHA-256 confirme que les deux pistes vidéo H.264 sont identiques. `ffprobe` relève 121,5 s en 1080p, huit chapitres, des sous-titres français mis à jour et de l’audio AAC stéréo. Le décodage complet FFmpeg réussit avec un niveau de crête de −1,3 dBFS. `node .tool-tmp/presentation-playback.mjs build/presentation/f1-neural-racing-presentation-commentee.mp4` vérifie l’ouverture, le saut au diagnostic et la fin dans Chrome. [Version commentée](build/presentation/f1-neural-racing-presentation-commentee.mp4)

## Révision de la diction de la présentation

- `.venv/Scripts/python.exe .tool-tmp/revision-edit.py` synthétise la narration française directement avec Chatterbox Multilingual ONNX. L’audio de référence isole neuf secondes d’un entretien où David Croft parle seul. Les phrases sont plus courtes pour ménager les pauses et le texte est vérifié localement avec Whisper. [Entretien Sky Sports F1](https://www.youtube.com/watch?v=tDWh1IAAXow) · [Modèle Chatterbox Multilingual ONNX](https://huggingface.co/onnx-community/chatterbox-multilingual-ONNX)
- `revision-edit.py --retake` reprend les phrases qui contenaient des mots ambigus. `select` compare les prises vérifiées et `mux` ajuste les sous-titres et le mix autour de la diction retenue. La voix reste une synthèse. Les chapitres, les sons du jeu et la musique du montage sont repris dans le nouvel export.
- Les 18 passages tiennent à leur débit de synthèse dans le montage. Le taux moyen d’erreur de caractères mesuré par la transcription automatique est de 2,4 %. `ffprobe` confirme un MP4 de 121,5 s en 1080p avec huit chapitres. Le contrôle SHA-256 retrouve les mêmes images et une piste audio différente. FFmpeg décode les 3 645 images et l’audio complet, avec une crête à −0,9 dBFS. `presentation-playback.mjs` vérifie l’ouverture, le saut au diagnostic et la fin dans Chrome. [Vidéo avec la voix révisée](build/presentation/f1-neural-racing-presentation-voix-revisee.mp4)

## Présentation avec le thème orchestral

- `.venv/Scripts/python.exe .tool-tmp/presentation-orchestra-edit.py` reprend la voix française Piper SIWIS, les sons du simulateur, les sous-titres et les chapitres de la première présentation. Le morceau retient le passage de 69,28 à 190,78 s de l’interprétation en concert, à son tempo d’origine. Le niveau RMS de l’orchestre est de 22,6 dB sous celui de la voix pendant les échantillons parlés mesurés. [Thème F1 de Brian Tyler en concert](https://www.youtube.com/watch?v=8AYy-BcjRXg)
- Le carton de conclusion précède le retour du logo à 1:56,70. Le logo rétrécit sur le décor rouge et noir de l’ouverture. L’accord final culmine à 1:58,12, puis l’image et le son s’éteignent ensemble. La comparaison SHA-256 des 3 408 premières images H.264 confirme que l’ouverture et les plans du simulateur sont repris à l’identique.
- `ffprobe` mesure 121,5 s pour l’image et l’audio, 3 645 images en 1080p à 30 images/s et huit chapitres. `ffmpeg -xerror -af volumedetect` décode l’export entier avec une crête à −1,0 dBFS. `node .tool-tmp/presentation-playback.mjs build/presentation/f1-neural-racing-presentation-orchestrale.mp4` vérifie la lecture dans Chrome, le saut au diagnostic et la fin de la vidéo. Ouvrir le fichier dans Chrome ou un lecteur vidéo local. [Présentation orchestrale](build/presentation/f1-neural-racing-presentation-orchestrale.mp4)

## Mise en ligne du code sur GitHub

- La branche `main` est destinée au dépôt `simitry/F1-simulator-game`. `git ls-remote` a confirmé qu’il était accessible et qu’il ne contenait aucune branche avant le premier envoi. Les exports vidéo et les rapports locaux restent dans les répertoires ignorés. [Dépôt du simulateur](https://github.com/simitry/F1-simulator-game)
- `npm.cmd --prefix frontend test` valide 42 tests. `npm.cmd --prefix frontend run build` produit 56 fichiers pour environ 17 Mo, dont le moteur WebAssembly et les modèles ONNX. Vite signale encore des blocs de plus de 500 ko après minification.
- GitHub Pages sert le build statique sans serveur applicatif. Le workflow **Version Web** compile la branche à chaque push et publie le site sur déclenchement manuel depuis `main` après sélection de **GitHub Actions** dans les paramètres Pages. [Instructions de publication](README.md#livraison-web)

## Publication GitHub Pages

- L’API GitHub a confirmé que Pages utilisait **GitHub Actions**. Le déclenchement de **Version Web** sur `main` a réussi pour le commit `d431379`. [Déploiement GitHub Actions](https://github.com/simitry/F1-simulator-game/actions/runs/46684046914)
- La page et le moteur répondent en HTTP 200. Le fichier WebAssembly est servi avec le type `application/wasm`. `node .tool-tmp/pages_release_ui.mjs` a chargé Spa dans Chrome et vérifié le pilotage autonome en cockpit sur le sec, puis en poursuite sous la pluie. [Version publique](https://simitry.github.io/F1-simulator-game/)
