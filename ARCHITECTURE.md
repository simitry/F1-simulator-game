# Architecture

Le dépôt sépare le frontend React et TypeScript dans `frontend/`, le moteur C++17 dans `simulation_core/` et les outils Python. La chaîne historique collecte dans `ai_training/collection/` et normalise dans `ai_training/preprocessing/`. Le frontend lit les figures et le rapport JSON associé. `circuit_tools/` importe et valide les lignes cartographiques. La carte Canvas et le scénario natif partagent `data/circuits/monza/2024/circuit.json` comme référence géométrique.

L’API native de `SimulationEngine` reçoit la configuration initiale et une commande par pas. Elle publie un `SimulationSnapshot` qui contient l’état après intégration, le compteur, les commandes appliquées, les forces et l’accélération corporelle. Le scénario en ligne de commande lit ces instantanés pour écrire sa trace. Le pont WebAssembly utilisera la même autorité physique. [Modèle et équations](PHYSICS.md)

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
