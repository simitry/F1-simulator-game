# Circuits cartographiés · Saison 2024

| Circuit | Instantané OSM, 12 h UTC | Longueur officielle | Axe reconstruit |
| --- | --- | ---: | ---: |
| [Monza](monza/2024/README.md) | 1er septembre 2024 | 5 793 m | 5 793,439 m |
| [Spa-Francorchamps](spa/2024/circuit.json) | 28 juillet 2024 | 7 004 m | 7 004,289 m |
| [Silverstone](silverstone/2024/circuit.json) | 7 juillet 2024 | 5 891 m | 5 891,044 m |
| [Jeddah](jeddah/2024/circuit.json) | 9 mars 2024 | 6 174 m | 6 169,449 m |

Chaque dossier conserve les versions des voies et nœuds OSM, les paramètres de reconstruction et le JSON métrique utilisé par Canvas. À Spa, la sélection vient de la relation 284560 et de son historique. À Silverstone et Jeddah, les voies ont été sélectionnées dans l’API OSM et remises dans l’ordre du Grand Prix. Les voies historiques de Jeddah ont été identifiées grâce au groupe de modifications 148257338. **© OpenStreetMap contributors, ODbL 1.0.** [Attribution](https://www.openstreetmap.org/copyright) · [Licence ODbL](https://opendatacommons.org/licenses/odbl/1-0/) · [Historique Spa](https://api.openstreetmap.org/api/0.6/relation/284560/history.json) · [Modifications à Jeddah](https://www.openstreetmap.org/changeset/148257338)

Les limites sont des décalages à largeur constante. La largeur de 12 m choisie pour les trois circuits ajoutés est une hypothèse. Les axes des stands sont cartographiés et se raccordent à la piste par des nœuds OSM. La voie des stands de Jeddah porte une largeur OSM de 4 m. Spa dispose d’un profil dérivé d’un modèle altimétrique public. [Sources et régénération du relief](../../DATA_SOURCES.md#relief-de-spa-francorchamps)

Les protections sont des décalages locaux estimés à partir des axes OSM de 2024. Elles reprennent un recul plus étroit à Jeddah et élargissent certains dégagements autour des virages nommés sur les autres circuits. Les plans et notes officielles servent de références visuelles. Les coordonnées et modèles de protections, mâts et bâtiments sont des estimations du projet.

| Circuit | Éléments de fidélité | Référence |
| --- | --- | --- |
| Monza | Glissières, protections des virages et bandes de gravier de 2,5 m dans les deux premières chicanes | [Notes FIA 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Italian%20Grand%20Prix%20-%20Race%20Director%27s%20Event%20Notes%20V2.pdf) |
| Spa-Francorchamps | Relief Copernicus, gravier à La Source et Bruxelles, dégagements du Raidillon et tribune stylisée | [Travaux du circuit](https://www.spa-francorchamps.be/fr/news/258_2022-une-saison-tournee-vers-le-futur-both-on-and-off-the-track) · [Notes FIA 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Belgian%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map%2C%20Pit%20Lane%20Drawing%20and%20Red%20Zones%20V2.pdf) |
| Silverstone | Dégagements ouverts à Copse, Maggotts–Becketts–Chapel et Stowe, bâtiment stylisé sur la ligne droite | [Guide média du circuit 2024](https://www.silverstone.co.uk/sites/default/files/pdf/2024%20Formula%201%20Qatar%20Airways%20British%20Grand%20Prix%20-%20Media%20Guide.pdf) |
| Jeddah | Murs rapprochés, petits dégagements asphaltés, garages et projecteurs sur le tour complet | [Plan FIA 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Jeddah%20Event%20-%20Circuit%20Map%20-%20Jeddah%202024.pdf) · [Présentation du Grand Prix nocturne](https://saudipedia.com/en/formula-racing-in-saudi-arabia) |

Pour les trois ajouts, la ligne de contrôle et les secteurs reposent sur l’alignement rigide de quatre tours OpenF1 2024 sur les axes OSM. Les positions proches du début de tour et des fins des secteurs 1 et 2 sont projetées sur l’axe. La médiane des quatre stations fixe chaque repère. Les écarts médians de l’alignement sont de 1,72 m à Spa, 2,82 m à Silverstone et 2,48 m à Jeddah. L’écart maximal entre les quatre estimations d’un même repère atteint respectivement 32 m, 19 m et 126 m. Les positions historiques servent aux repères de chronométrage. Les lignes de départ distinctes et les grilles des trois ajouts restent à relever. [Canaux OpenF1](https://openf1.org/docs/)

Régénération hors ligne depuis la racine du dépôt.

```powershell
foreach ($circuit in 'monza', 'spa', 'silverstone', 'jeddah') {
    .\.venv\Scripts\python.exe -m circuit_tools.build_monza --circuit $circuit
}
```

Références des longueurs officielles. [Monza](https://www.formula1.com/en/racing/2024/italy) · [Spa](https://www.formula1.com/en/racing/2024/belgium) · [Silverstone](https://www.formula1.com/en/racing/2024/great-britain) · [Jeddah](https://www.formula1.com/en/racing/2024/saudi-arabia)
