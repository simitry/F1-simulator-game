# Feuille de route

Le [cahier des charges](PROJECT_SPEC.md) fixe le périmètre et les critères détaillés. Le [journal de progression](PROGRESS.md) contient les résultats et blocages observés. La phase 17 clôt la feuille de route. La mise en ligne publique dépend de la destination d’hébergement.

La phase 0 est vérifiée sur Windows. Le test FastF1 confirme les participants et documente l’accès F1 TV requis pour la télémétrie. La page locale affiche le graphique OpenF1 et les chronos des quatre pilotes.

La phase 1 est vérifiée pour quatre séances de qualifications 2024 et quatre pilotes. Le dataset contient 228 tours et 92 825 mesures voiture. Les quatre figures, le rapport de qualité et la reconstruction hors ligne ont été vérifiés.

La phase 2 couvre les cartes de Monza, Spa-Francorchamps, Silverstone et Jeddah pour 2024. Les définitions métriques suivent le même format, avec bords estimés, stands et repères de secteurs. Les futures phases par circuit ajoutent le relief, les équipements et les scénarios propres à chacun.

La phase 3 est vérifiée en natif sur Windows. La monoplace accélère, freine et braque à un pas de 60 Hz. Les bilans de forces, la saturation d’adhérence et le rejeu déterministe sont couverts par CTest.

La phase 4 exécute le moteur C++ compilé avec Emscripten dans le navigateur. La carte affiche la monoplace à partir des instantanés WebAssembly. Le test de parité compare l’essai de traction et de freinage au scénario natif.

La phase 5 expose les forces, les rayons, les contacts et la trajectoire simulée sur la carte, avec des graphiques et un pas individuel.

La phase 6 fournit un pilote de référence à règles et le chronométrage simulé des tours. Le même contrôleur a bouclé trois tours à Monza et un tour sur chacun des trois autres circuits 2024.

La phase 7 fournit quatre modèles entraînés sur les qualifications 2024. L’inférence ONNX Web influe sur l’allure, et l’inspecteur expose les prédictions, les activations, les corrections et les commandes appliquées.

La phase 8 propose la carte 2D, le suivi 2D de dessus et trois caméras 3D sur les quatre circuits. Les cinq vues partagent le moteur, le chronométrage et le pilote actif.

La phase 9 ajoute les profils sonores V8 et V10, les changements de rapport, les pneus, le vent et les impacts. Les volumes se règlent par catégorie et le diagnostic affiche les signaux du synthétiseur.

| Phase | Livrable | Critère de passage |
| --- | --- | --- |
| **0 · Initialisation** | Git, React/TypeScript, CMake/C++17, Python, documentation et tests initiaux | Vérifier chaque environnement ou documenter son blocage. Effectuer l’essai FastF1 Monza si les prérequis le permettent. |
| **1 · Données F1** | Collecte, rapport de qualité, trajectoires et premier dataset | Validé pour les qualifications 2024. Réponses mises en cache, premier dataset Parquet et trajectoires visibles sur les quatre circuits. |
| **2 · Quatre circuits 2024** | Tracés 2D, axes, limites et segments | Géométries validées et sélectionnables dans l’application locale. |
| **3 · Physique C++** | Véhicule, forces et pas fixe | Réponses et bilans vérifiés en Debug et Release. Essai de freinage natif reproduit à Monza. |
| **4 · WebAssembly** | Compilation, pont TypeScript, affichage de la monoplace et instantanés | Moteur C++ exécuté dans Chrome et résultats vérifiés par comparaison au scénario natif. |
| **5 · Diagnostic initial** | Forces, capteurs, collisions, trajectoire, graphiques et pas manuel | Rayons et contacts couverts par les tests du moteur. Graphiques et pas individuels vérifiés dans Chrome. |
| **6 · Pilote de référence** | Pure Pursuit, PID, freinage anticipé, récupération et chronométrage | Trois tours consécutifs sans contact à Monza et récupération d’un départ décalé. |
| **7 · Premier réseau** | Profils, clonage comportemental, export, inférence et inspecteur | Modèles évalués sur une séance tenue à l’écart. Décisions et tours vérifiés en simulation. Premier MVP. |
| **8 · Cockpit 3D** | Pistes et monoplace low poly, cockpit, poursuite et vue aérienne | Continuité du pas, de la vitesse et du pilotage lors des changements de vue. |
| **9 · Audio** | Moteurs V8 et V10, rapports, frottements, pneus, impacts et mixage | Signal et événements vérifiés avec Web Audio et le moteur de simulation. |
| **10 · Plusieurs agents** | Course à quatre pilotes, capteurs, contacts, dépassements et défense | Course complète vérifiée à Monza. Deuxième MVP. |
| **11 · Météo et pneus** | Météo par zone, cinq composés, adhérence, température, usure et diagnostic | Distance de freinage mesurée sur sec et humide. Comportement vérifié en course sous la pluie. |
| **12 · Stratégie** | Courses de 1 à 5 tours, voie des stands physique, choix des gommes et diagnostic | Quatre changements de gomme et quatre arrivées sur chacun des quatre circuits sous forte pluie. Coûts vérifiés pour l’usure et le temps restant. |
| **13 · Spa-Francorchamps** | Axe OSM 2024, relief Copernicus, gravité de pente, terrain et caméras 3D | Tours sur sec, sous forte pluie et avec le relevé OpenF1. Profil, immobilisation en pente et synchronisation 2D/3D vérifiés. |
| **14 · Silverstone** | Tracé OSM 2024, maillage de Maggotts–Becketts–Chapel et diagnostic latéral | Reconstruction identique, tour sans contact, accélérations des deux côtés et quatre inversions significatives dans le scénario de référence. |
| **15 · Jeddah** | Tracé OSM 2024, murs au bord de piste, éclairage et exercice avec voiture arrêtée | Reconstruction identique, masquage par les murs, évitement sans contact et choc volontaire contre une barrière vérifiés. |
| **16 · Amélioration IA** | Quatre profils réentraînés, comparatif à voiture égale et inspecteur avec connexions filtrables | Mesures sur les qualifications réservées de Jeddah et huit tours simulés sans contact à Monza et Jeddah. |
| **17 · Finalisation** | Quatre scénarios, télémétrie et exports, comparaison OpenF1, optimisation et version Web statique | Scénarios et mesures vérifiés. Version statique livrée. Dépôt GitHub identifié. Publication du site à déclencher depuis le workflow Version Web si GitHub Pages est retenu. |

Le réglage après la phase 17 couvre le clavier, la reprise après choc, la pluie et la trajectoire de course. Critères suivis dans `PROGRESS.md` : passage du premier virage de Jeddah à environ 60 km/h sur le sec, brume de roue en 2D et en 3D, pointes au-delà de 200 km/h à Spa et Jeddah et tours sans contact. L’écart entre le tour lancé simulé et la pole de Jeddah reste le repère du prochain réglage de performance.

Le réglage des limites de piste ajoute la sortie et le retour en conduite libre, la perte d’adhérence progressive en dégagement et le freinage au clavier selon l’adhérence. Les critères incluent la conservation du comportement des courses sur les quatre circuits et des barrières dans les exercices dédiés.

La révision du rendu et du pilotage vérifie la pluie en 2D et en 3D, le gel du rendu en pause, la réponse du clavier à 220 km/h et la dynamique des profils sonores V8 et V10.

La calibration suivante utilise le freinage 2024 de Jeddah comme repère. La ligne est sélectionnée par comparaison en boucle fermée sur chaque circuit. Le résultat doit raccourcir les tours lancés, conserver les courses sur le sec et sous la pluie et maintenir une marge de dérive à 220 et 290 km/h.

Le rendu de pluie vérifie la variation de taille et de vitesse des gouttes, les impacts sur l’asphalte et la distinction entre une averse active et une piste en assèchement. L’animation suit le pas simulé, y compris en pause et lors du pas individuel.

Le contre-la-montre, les styles de pilotage, les dégâts et les monoplaces détaillées prolongent la phase 17. Les critères couvrent un tour lancé valide, les trois secteurs, la restauration du record, le fantôme et le guide en 2D et en 3D. Les essais comparent l’allure des quatre styles à voiture égale, vérifient une course sur le sec et sous forte pluie sur chaque circuit, puis contrôlent les dégâts persistants après impact et la densité accrue de la pluie.

Le travail de fidélité des quatre circuits précède la course contre l’IA. Les critères couvrent les protections visibles en 2D et en 3D, les sorties franchissables jusqu’aux protections physiques, un passage aux stands sur chaque tracé et l’éclairage nocturne autour de Jeddah. La géométrie conserve la saison 2024 et signale les emplacements estimés des protections et des équipements.

L’éclairage nocturne de Jeddah doit rester fixe tout au long du circuit. La vérification compare le rendu à caméra fixe après avoir déplacé la monoplace, dans les trois niveaux de qualité.

L’extension de pilotage ajoute des halos visibles à distance, la trajectoire activable dans tous les modes, la course contre trois IA, la manette, les arrêts et réparations, les drapeaux jaunes, le replay, les fantômes historiques et le coach par virage. Les critères couvrent un arrêt demandé par le joueur avec changement de pneus, un drapeau déclenché par une voiture à l’arrêt, un passage mesuré à Jeddah et l’activation du guide en dehors du contre-la-montre. Les sessions de qualification courtes et les défis de course sont exclus de ce lot.

La révision du braquage manuel vérifie la stabilité au relâchement vers 75 km/h, la rapidité d’inscription à 120 km/h, la progressivité du stick et la marge de dérive à 220 et 290 km/h. Le premier virage de Jeddah reste franchissable à environ 60 km/h.

L’extension de course ajoute le sillage, les cinq feux, le patinage de départ, les alertes de dérive et la radio. Les arrêts ajoutent la stratégie automatique du joueur, les garages d’équipe et la limite de 80 km/h. Les critères couvrent la diminution de traînée et d’appui dans le sillage, la mesure d’un départ valide, les pénalités au chrono et un changement de gomme avec et sans limiteur. Les quatre pilotes doivent terminer sur chaque circuit, avec un arrêt de chacun dans le test sous forte pluie.

La révision des arrêts distingue les dégâts, l’usure mesurée, l’usure prévue, les changements météo et la règle d’un arrêt en course de trois tours ou plus. Elle valide des courses sur les quatre circuits et des courses courtes sur le sec sans passage systématique au box. La tour de chronométrage et les contrôles sont vérifiés sur ordinateur et téléphone. Le laboratoire NEAT doit lancer une population sans modèle historique ni contrôleur de secours, mesurer chaque essai avec le moteur et exporter un génome. Le tour complet et la généralisation servent à évaluer l’apprentissage obtenu.

La grille de début 2024 ajoute vingt pilotes synchronisés et dix garages et monoplaces identifiables. Les vérifications couvrent les arrivées sur les quatre circuits, le partage des garages, le chrono au clavier, une entrée aux stands au-dessus de la limite et la restitution des commandes. Les animations de dépose et de repose suivent le temps réel du service. Le recalcul des trajectoires compare les nouvelles configurations aux trajectoires précédentes sur deux tours avec le même moteur.

Le HUD partage un seul affichage de vitesse entre la carte et les caméras 3D. Le chrono suit le bandeau et les feux restent lisibles sur écran étroit. Le cockpit affiche les mesures de transmission et de pédales en bas de la vue.

La caméra TV de la course autonome à vingt couvre le peloton, privilégie les dépassements et cadre les duels serrés. Les critères couvrent la rotation des pilotes, la lecture des événements simulés, le verrouillage manuel depuis le classement et la reprise de la réalisation automatique.

Le rythme de la réalisation TV maintient le même pilote au moins trois secondes simulées entre les changements automatiques en course. Pour un même pilote, l’angle de piste reste en place au moins deux secondes simulées.

Le réglage du peloton à vingt vise un écart réduit entre le leader et les poursuivants ainsi que des dépassements détectés dans des courses normales. Les validations comparent les écarts simulés sur les quatre tracés, les arrivées sous forte pluie et les arrêts obligatoires sur trois tours. La grille complète tient compte des chronos historiques disponibles pour les quatre pilotes à profil ONNX.

La stratégie par constructeur et les courses de 1 à 20 tours prolongent la phase 17. Les critères couvrent l’échelonnement des premiers arrêts sur le sec, des choix de gommes différents sous une même averse, plusieurs arrêts par voiture, le partage du box et la priorité de la piste en sortie.

Le réglage des pneus permet de choisir le composé ou de déléguer la stratégie du départ et des arrêts. La vérification pluie couvre vingt voitures en vue TV, un choix automatique adapté à la piste et une demande d’arrêt manuelle en course contre l’IA.

La circulation aux stands sépare la voie de passage des dix emplacements. Les vérifications couvrent deux équipes devant des boxes voisins, deux équipiers partageant un box, la priorité lors de la réinsertion, le limiteur et le retour en piste sur les quatre circuits.

Le raccord de sortie élargi permet de rejoindre un créneau avec une adaptation de vitesse. Les essais vérifient la réinsertion en mouvement, le freinage quand le passage se ferme et le maintien du limiteur jusqu’au portique.

L’observation de l’entraînement NEAT inclut le suivi d’un candidat en 2D et en 3D, un diagnostic des forces et des capteurs, le bilan cumulé des essais et la relecture du meilleur essai. Le calcul se poursuit jusqu’au premier tour autonome valide ou jusqu’à l’arrêt manuel. Les critères couvrent le dépassement de l’ancienne limite de générations, l’arrêt sur un tour complet, la synchronisation du diagnostic et des vues, la pause et la relecture. L’obtention d’un tour sur chacun des quatre tracés reste un objectif d’évaluation de l’apprentissage.

L’extension du sélecteur couvre les 24 tracés de 2024. Chaque circuit partage ses bords, ses stands et son chronométrage avec les modes de simulation. Les critères de livraison couvrent un tour du pilote à règles, un départ à vingt et le cycle complet du pit-stop manuel. Les relevés, le relief et l’étalonnage historique propres aux vingt nouveaux sites restent des objectifs distincts.

Les 24 décors utilisent des palettes, des repères et une végétation adaptés au site. Monaco doit montrer la ville et le port, avec la galerie du tunnel Louis-II visible au cockpit et franchissable dans toutes les vues. La conduite au clavier affiche la monoplace choisie et démarre son chrono à l’extinction des cinq feux. Les deux modes à vingt utilisent une qualification simulée, puis le classement doit correspondre aux positions effectives de départ. Le mode clavier garde le pilote choisi dans la grille et lui transmet les commandes.

Le raccord du terrain de Spa doit dégager l’asphalte, les accotements et la voie des stands sur le tour entier. La vérification échantillonne les triangles du rendu et contrôle le cockpit à Blanchimont, la poursuite au Raidillon et la vue aérienne aux stands.

La reconstruction du maillage 3D de Spa prolonge la phase 13. Les critères vérifient la continuité des normales de l’asphalte, le raccord d’altitude aux deux extrémités des stands, l’absence de croisement des glissières et l’assise des décors sur la pente. Le contrôle visuel couvre les secteurs principaux et les accès aux stands en cockpit, en poursuite et en vue aérienne.

À Spa, l’entrée des stands doit être identifiable avant la bifurcation par un panneau et un marquage au sol visibles sur le sec et sous la pluie. Le marquage suit le couloir partagé dans les vues rapprochées. Un arrêt complet au clavier vérifie l’approche et la restitution des commandes.

La bande-annonce de la phase 17 présente la course, les circuits, la pluie, les stands et le laboratoire NEAT à partir de captures du simulateur. La livraison comprend un MP4 avec titres en français et une piste audio vérifiée jusqu’à la fin.

La présentation complète ouvre par une animation du logo F1. Elle montre la course, la météo, les stands et le laboratoire sans portraits. Son chapitre de diagnostic doit rendre lisibles les forces pendant un freinage et un virage, les huit rayons, les mesures et les courbes. L’export comprend une voix off française, des sous-titres sélectionnables et des chapitres.

La variante commentée de la présentation adapte le timbre de la narration à l’extrait de référence. Elle garde les images et les chapitres et synchronise les sous-titres français avec le nouveau texte. Le fichier identifie la voix de synthèse.

La révision de la narration part d’un extrait d’entretien isolé. Le contrôle porte sur l’intelligibilité des phrases, leur durée dans le montage, les niveaux du mix et la lecture de l’export complet.

Le montage orchestral reprend la narration française de la première présentation. Les critères couvrent une musique de fond ajustée à la durée du film, un mix en retrait pendant les passages parlés et une animation fermante où le logo F1 rétrécit avant un fondu synchronisé avec la fin de la musique.
