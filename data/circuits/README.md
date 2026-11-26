# Circuits cartographiés · Saison 2024

| Circuit | Instantané OSM, 12 h UTC | Longueur officielle | Axe reconstruit |
| --- | --- | ---: | ---: |
| [Monza](monza/2024/README.md) | 1er septembre 2024 | 5 793 m | 5 793,439 m |
| [Spa-Francorchamps](spa/2024/circuit.json) | 28 juillet 2024 | 7 004 m | 7 004,289 m |
| [Silverstone](silverstone/2024/circuit.json) | 7 juillet 2024 | 5 891 m | 5 891,044 m |
| [Jeddah](jeddah/2024/circuit.json) | 9 mars 2024 | 6 174 m | 6 169,449 m |

Chaque dossier conserve les versions des voies et nœuds OSM, les paramètres de reconstruction et le JSON métrique utilisé par Canvas. À Spa, la sélection vient de la relation 284560 et de son historique. À Silverstone et Jeddah, les voies ont été sélectionnées dans l’API OSM et remises dans l’ordre du Grand Prix. Les voies historiques de Jeddah ont été identifiées grâce au groupe de modifications 148257338. **© OpenStreetMap contributors, ODbL 1.0.** [Attribution](https://www.openstreetmap.org/copyright) · [Licence ODbL](https://opendatacommons.org/licenses/odbl/1-0/) · [Historique Spa](https://api.openstreetmap.org/api/0.6/relation/284560/history.json) · [Modifications à Jeddah](https://www.openstreetmap.org/changeset/148257338)

Les limites sont des décalages à largeur constante. La largeur de 12 m choisie pour les trois circuits ajoutés est une hypothèse. Les axes des stands sont cartographiés et se raccordent à la piste par des nœuds OSM. La voie des stands de Jeddah porte une largeur OSM de 4 m. Spa dispose d’un profil dérivé d’un modèle altimétrique public. Les barrières et les vibreurs visibles en 3D sont stylisés. [Sources et régénération du relief](../../DATA_SOURCES.md#relief-de-spa-francorchamps)

Pour les trois ajouts, la ligne de contrôle et les secteurs reposent sur l’alignement rigide de quatre tours OpenF1 2024 sur les axes OSM. Les positions proches du début de tour et des fins des secteurs 1 et 2 sont projetées sur l’axe. La médiane des quatre stations fixe chaque repère. Les écarts médians de l’alignement sont de 1,72 m à Spa, 2,82 m à Silverstone et 2,48 m à Jeddah. L’écart maximal entre les quatre estimations d’un même repère atteint respectivement 32 m, 19 m et 126 m. Les positions historiques servent aux repères de chronométrage. Les lignes de départ distinctes et les grilles des trois ajouts restent à relever. [Canaux OpenF1](https://openf1.org/docs/)

Régénération hors ligne depuis la racine du dépôt.

```powershell
foreach ($circuit in 'monza', 'spa', 'silverstone', 'jeddah') {
    .\.venv\Scripts\python.exe -m circuit_tools.build_monza --circuit $circuit
}
```

Références des longueurs officielles. [Monza](https://www.formula1.com/en/racing/2024/italy) · [Spa](https://www.formula1.com/en/racing/2024/belgium) · [Silverstone](https://www.formula1.com/en/racing/2024/great-britain) · [Jeddah](https://www.formula1.com/en/racing/2024/saudi-arabia)
