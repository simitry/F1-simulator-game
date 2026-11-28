# Sources de données

| Source | Rôle | État |
| --- | --- | --- |
| [FastF1](https://github.com/theOehrly/Fast-F1) | Bibliothèque Python pour le chronométrage, la télémétrie, les positions, les pneus et la météo disponibles. | Source de l’essai Monza. |
| [OpenF1](https://openf1.org/docs/) | Archive historique gratuite pour la télémétrie, le trafic, les arrêts et la météo. | Source principale du dataset 2024. Mesures et positions vérifiées pour les quatre pilotes sur les quatre séances ciblées. |
| [Jolpica F1](https://github.com/jolpica/jolpica-f1) | Calendriers, classifications et résultats historiques. | Chronos de référence Q1, Q2 et Q3. |
| [Calendrier officiel F1 2024](https://www.formula1.com/en/racing/2024) | Confirme les quatre épreuves et leurs dates. | Rapproché des quatre sessions OpenF1. |
| [Résultats officiels des qualifications de Monza 2024](https://www.formula1.com/en/results/2024/races/1244/italy/qualifying) | Confirment la participation de Verstappen, Hamilton, Leclerc et Norris. | Référence distincte pour vérifier la liste des pilotes. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Source géométrique sous ODbL 1.0. | Axe et voie des stands de Monza, reconstruits depuis les versions actives au 1er septembre 2024. |

La [fiche PyPI de FastF1](https://pypi.org/project/fastf1/) décrit la licence MIT de la bibliothèque. Les données sous-jacentes ont leurs propres conditions. Le cache, les mesures et les graphiques de l’essai restent dans des dossiers ignorés par Git.

## Essai Monza 2024

FastF1 remonte les classifications via Jolpica F1 lorsque le flux F1 est indisponible. Le test a confirmé les quatre pilotes. L’archive F1 de télémétrie requiert une authentification F1 TV Access ou supérieure depuis octobre 2026. [Documentation FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/docs/api_reference/accounts_auth.rst)

L’essai cible les qualifications du 31 août, manche 16. Le script sélectionne pour chaque pilote le meilleur tour personnel parmi ceux marqués fiables par FastF1. Il extrait les canaux voiture via `Lap.get_car_data(interpolate_edges=False)` et conserve les lignes de provenance `car`. La vitesse est en km/h, l’accélérateur en pourcentage, le freinage en booléen, le régime en tr/min et le rapport en entier. Les horodatages de la source sont exposés en UTC et le temps relatif est dérivé de l’instant de début de tour FastF1. Les valeurs d’accélérateur hors de l’intervalle 0–100 restent dans le CSV et sont exclues du graphique.

Les points du graphique représentent uniquement des échantillons de la source. L’axe temporel aligne le début des tours. Une comparaison virage par virage nécessitera un alignement spatial et une géométrie vérifiée. L’essai ne permet pas d’isoler les effets du pilote, de la voiture ou des conditions de session.

Référence des canaux et de l’origine des échantillons. [FastF1 3.9.2, code et documentation de `Telemetry`](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/fastf1/core.py)

## Visualisation exploratoire OpenF1

La figure locale utilise `laps` et `car_data` pour la session 9586. Pour chaque pilote, le script prend le tour chronométré le plus rapide doté d’une heure de départ et exclut les tours de sortie des stands. Les points affichent les valeurs transmises par OpenF1, sans rééchantillonnage. La date de départ du tour est approximative selon OpenF1. Les fenêtres et le zéro de l’axe horizontal héritent de cette approximation. [Référence OpenF1](https://openf1.org/docs/)

## Dataset de qualifications 2024

| Table Parquet | Contenu |
| --- | --- |
| `sessions` | Saison, manche, circuit, événement, identifiants et début programmé de séance en UTC. |
| `laps` | Numéro de tour, chrono, secteurs, départ estimé et fin de fenêtre, recoupement Jolpica, composé, âge estimé des pneus et indicateurs de couverture. |
| `telemetry` | Horodatage, vitesse en km/h et m/s, accélérateur, freinage, régime, rapport, indicateur DRS, temps relatif, distance estimée et position alignée avec provenance. |
| `positions` | Horodatage des coordonnées voiture reçues, valeurs numériques brutes et équivalents métriques estimés. |
| `weather` | Températures, humidité, pression, pluie et vent, avec horodatages de la source. |
| `stints` | Relais des quatre pilotes, tours de début et de fin, composé et âge annoncé en début de relais. |

Les clés communes sont la saison, le circuit et la séance. Les tables par pilote et par tour ajoutent le dossard, le code pilote et le numéro de tour. Les réponses du contrôle de course, des passages aux stands et du classement instantané sont archivées dans le cache brut. Le flux d’écarts au leader est réservé aux courses. Pour ces manches, une durée passée dans la voie des stands peut être disponible. Le temps d’immobilisation n’est publié par OpenF1 qu’à partir du Grand Prix des États-Unis 2024. [Canaux OpenF1](https://openf1.org/docs/)

Les tours retenus ont un départ horodaté, trois secteurs dont la somme s’écarte de 0,01 s au plus du chrono et une fenêtre couverte à au moins 90 % par les horodatages de vitesse valides. Le rapprochement Jolpica utilise la durée au millième. Le champ `official_time_match` indique le ou les segments concordants. La validité sportive des autres tours reste indéterminée.

Les positions alignées sont observées à l’horodatage exact ou interpolées linéairement entre deux points d’un même tour espacés d’au plus 0,75 s. Les autres restent nulles. La distance estimée intègre la vitesse à partir du premier échantillon, jusqu’au premier intervalle de plus de 0,75 s ou à une vitesse manquante. L’âge estimé du pneu découle du nombre de tours écoulés à partir d’un relais identifié.

Le facteur de conversion de 0,1 m par unité reprend l’échelle du canal de position documentée par FastF1. OpenF1 décrit un repère cartésien approximatif sans unité explicite. Les longueurs planaires estimées des 16 tours affichés atteignent de 96,1 % à 99,2 % des longueurs nominales publiées. Ce contrôle donne un ordre de grandeur. [Positions FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/fastf1/core.py) · [Monza](https://www.formula1.com/en/racing/2024/italy) · [Spa](https://www.formula1.com/en/racing/2024/belgium) · [Silverstone](https://www.formula1.com/en/racing/2024/great-britain) · [Jeddah](https://www.formula1.com/en/racing/2024/saudi-arabia)

### Provenance

- **Observé** · valeur transmise par la source et associée à son horodatage.
- **Interpolé** · valeur recalculée entre des échantillons, avec méthode et intervalle.
- **Estimé** · quantité inférée, telle que la distance intégrée à partir de la vitesse ou une largeur de piste approximative.
- **Simulé** · état généré par le moteur, avec version, scénario et graine.

La pression exacte de freinage, l’angle du volant, la température interne des pneus et la charge de carburant demandent des sources ou des estimations distinctes. Les positions d’un tour décrivent le passage d’une voiture. Les limites et la ligne centrale seront issues d’une reconstruction géométrique documentée.

## Observations utilisées pour les profils neuronaux

Pour chaque pilote et séance, les tours situés à moins de 4,5 % de son meilleur temps constituent la cohorte. Les exemples utilisent la vitesse et l’accélérateur observés ainsi que le booléen de freinage OpenF1. Tout échantillon dont un canal requis manque est écarté. Une rotation et une translation ajustent les positions estimées au repère du tracé. L’ajustement utilise les positions de la séance sans les canaux de conduite. Les modèles de la phase 16 utilisent quinze moyennes locales de courbure absolue calculées entre 120 m derrière la station et 310 m devant. Les positions servent à associer les cibles observées aux stations.

La normalisation et les poids sont appris sur Monza et Silverstone. Spa sert au choix du point de sauvegarde et du seuil de freinage. Jeddah sert au test de généralisation. Les chronos et commandes affichés dans le simulateur sont des valeurs simulées. [Manifeste des modèles](frontend/src/physics/models/manifest.json)

## Rejeu météo

Le rejeu utilise les relevés OpenF1 du dataset `v1-bcda6921b388` dès la première mesure après le début prévu de chaque qualification. Les températures, l’humidité et la vitesse du vent proviennent du relevé. Le booléen de pluie est converti en indice d’intensité estimé de 0 ou 0,55. Les valeurs intermédiaires sont interpolées dans le temps. Le dépôt contient l’export compact et `python -m experiments.export_weather --dataset data/processed/qualifying-2024/v1-bcda6921b388` le régénère. [Relevés météo versionnés](frontend/src/physics/weather-history.json)

## Géométrie Monza 2024

L’instantané OpenStreetMap, l’axe et la voie des stands sont versionnés avec leur attribution. La FIA fournit la longueur de référence et les repères de secteurs. La plage de largeur publiée par l’autodrome sert à calculer les bords estimés. [Provenance, licence et vérifications de la géométrie](data/circuits/monza/2024/README.md)
## Relief de Spa-Francorchamps

Le profil 2024 utilise l’axe OSM déjà versionné et une tuile publique Copernicus DEM GLO-30 N50 E005, issue de la diffusion Copernicus DEM 2021. Le script interpole le modèle de surface aux stations de l’axe et des stands, lisse les profils au voisinage de 24 m et produit une grille de terrain de 28 m. Le SHA-256 de la tuile figure dans le JSON. Les altitudes restent des estimations issues d’un modèle de surface qui inclut végétation et infrastructures. Les épures du circuit servent à repérer Eau Rouge et Raidillon. [Tuile publique](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N50_00_E005_00_DEM/Copernicus_DSM_COG_10_N50_00_E005_00_DEM.tif) · [Licence Copernicus GLO-30](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) · [Circuit de Spa-Francorchamps](https://www.spa-francorchamps.be/en/news/96_the-corners-of-the-spa-francorchamps-circuit)

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

```powershell
.\.venv\Scripts\python.exe -m circuit_tools.export_spa_elevation .tool-tmp/spa-glo30.tif data/circuits/spa/2024/elevation.json
```

## Enchaînement de Silverstone

Le diagnostic s’étend de l’entrée du segment OSM Maggotts au raccordement de Chapel Curve avec Hangar Straight. Ces repères occupent les stations 3 537,416 m à 4 205,276 m sur l’axe 2024. La plage et les limites proviennent du tracé OSM reconstruit. Les vibreurs et zones de dégagement 3D sont stylisés à partir de la courbure. Le plan officiel confirme l’ordre des virages. [Tracé versionné](data/circuits/silverstone/2024/circuit.json) · [Plan de Silverstone](https://www.silverstone.co.uk/sites/default/files/pdf/Drive-Silverstone-Joining-Instructions.pdf)

## Murs et éclairage de Jeddah

L’axe OSM 2024 se reconstruit sur 6 169,449 m, à 4,551 m de la longueur de 6 174 m indiquée par la FIA. Le diagnostic repère le premier enchaînement sur cet axe. Les murs rendus suivent les limites décalées par la largeur estimée de 12 m, avec des ouvertures visuelles aux raccordements de la voie des stands. Les hauteurs, les réflecteurs et l’implantation des lampes sont des paramètres du décor. [Tracé versionné](data/circuits/jeddah/2024/circuit.json) · [Plan FIA 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Jeddah%20Event%20-%20Circuit%20Map%20-%20Jeddah%202024.pdf)

## Courbes historiques intégrées

Un extrait des qualifications 2024 accompagne la version statique pour ce projet éducatif. Pour chaque pilote et circuit, le générateur choisit le tour le plus rapide de la cohorte alignée couvrant au moins 80 % des 144 portions. Pour chaque portion, il conserve la mesure la plus proche de son milieu et étiquette le type de position utilisé pour le rattachement à l’axe. Les portions vides restent sans valeur. La vitesse, l’accélérateur et le frein binaire sont observés via OpenF1. La station repose sur les positions estimées ou interpolées et sur la projection OSM. [Présentation et usages d’OpenF1](https://openf1.org/) · [Schéma des mesures](https://openf1.org/docs/)
