# Sources de données

| Source | Rôle | État |
| --- | --- | --- |
| [FastF1](https://github.com/theOehrly/Fast-F1) | Bibliothèque Python pour le chronométrage, la télémétrie, les positions, les pneus et la météo disponibles. | Source de l’essai Monza. |
| [OpenF1](https://openf1.org/docs/) | Archive historique gratuite pour la télémétrie, le trafic, les arrêts et la météo. | Mesures voiture vérifiées pour les quatre pilotes à Monza. Couverture des autres sessions à évaluer en phase 1. |
| [Jolpica F1](https://github.com/jolpica/jolpica-f1) | Calendriers, classifications et résultats historiques. | Source complémentaire. |
| [Calendrier officiel F1 2024](https://www.formula1.com/en/racing/2024) | Confirme les quatre épreuves de la saison candidate. | Vérifié pour Jeddah, Silverstone, Spa-Francorchamps et Monza. La couverture des flux reste à mesurer pour chaque session. |
| [Résultats officiels des qualifications de Monza 2024](https://www.formula1.com/en/results/2024/races/1244/italy/qualifying) | Confirment la participation de Verstappen, Hamilton, Leclerc et Norris. | Référence distincte pour vérifier la liste des pilotes. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Source géométrique candidate, avec attribution et licence ODbL. | Qualité, configuration historique et droits des dérivés à vérifier avant l’import. |

La [fiche PyPI de FastF1](https://pypi.org/project/fastf1/) décrit la licence MIT de la bibliothèque. Les données sous-jacentes ont leurs propres conditions. Le cache, les mesures et les graphiques de l’essai restent dans des dossiers ignorés par Git.

## Essai Monza 2024

FastF1 remonte les classifications via Jolpica F1 lorsque le flux F1 est indisponible. Le test a confirmé les quatre pilotes. L’archive F1 de télémétrie requiert une authentification F1 TV Access ou supérieure depuis octobre 2026. [Documentation FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/docs/api_reference/accounts_auth.rst)

L’essai cible les qualifications du 31 août, manche 16. Le script sélectionne pour chaque pilote le meilleur tour personnel parmi ceux marqués fiables par FastF1. Il extrait les canaux voiture via `Lap.get_car_data(interpolate_edges=False)` et conserve les lignes de provenance `car`. La vitesse est en km/h, l’accélérateur en pourcentage, le freinage en booléen, le régime en tr/min et le rapport en entier. Les horodatages de la source sont exposés en UTC et le temps relatif est dérivé de l’instant de début de tour FastF1. Les valeurs d’accélérateur hors de l’intervalle 0–100 restent dans le CSV et sont exclues du graphique.

Les points du graphique représentent uniquement des échantillons de la source. L’axe temporel aligne le début des tours. Une comparaison virage par virage nécessitera un alignement spatial et une géométrie vérifiée. L’essai ne permet pas d’isoler les effets du pilote, de la voiture ou des conditions de session.

Référence des canaux et de l’origine des échantillons. [FastF1 3.9.2, code et documentation de `Telemetry`](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/fastf1/core.py)

## Visualisation exploratoire OpenF1

La figure locale utilise `laps` et `car_data` pour la session 9586. Pour chaque pilote, le script prend le tour chronométré le plus rapide doté d’une heure de départ et exclut les tours de sortie des stands. Les points affichent les valeurs transmises par OpenF1, sans rééchantillonnage. La date de départ du tour est approximative selon OpenF1. Les fenêtres et le zéro de l’axe horizontal héritent de cette approximation. [Référence OpenF1](https://openf1.org/docs/)

## Provenance à conserver dans le futur dataset

- **Observé** · valeur transmise par la source et associée à son horodatage.
- **Interpolé** · valeur recalculée entre des échantillons, avec méthode et intervalle.
- **Estimé** · quantité inférée, telle que la distance intégrée à partir de la vitesse ou une largeur de piste approximative.
- **Simulé** · état généré par le moteur, avec version, scénario et graine.

La pression exacte de freinage, l’angle du volant, la température interne des pneus et la charge de carburant demandent des sources ou des estimations distinctes. Les positions d’un tour décrivent le passage d’une voiture. Les limites et la ligne centrale seront issues d’une reconstruction géométrique documentée.
