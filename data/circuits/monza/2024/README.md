# Autodromo Nazionale Monza · Grand Prix 2024

`osm_snapshot.json` conserve les 19 voies et les géométries de 307 nœuds uniques de la relation OpenStreetMap 284565, dans leurs versions actives au **1er septembre 2024 à 12 h UTC**. La relation était en version 32. Les objets modifiés après cette date ont été récupérés dans l’historique de l’API OSM. `layout.json` fixe l’ordre des 18 voies de la piste, la voie des stands, les repères et les paramètres de reconstruction. [Relation OSM v32](https://api.openstreetmap.org/api/0.6/relation/284565/32.json) · [Historique de la relation](https://api.openstreetmap.org/api/0.6/relation/284565/history.json)

Les données cartographiques et leur dérivé `circuit.json` sont sous **ODbL 1.0**. Attribution **© OpenStreetMap contributors**. Le JSON généré contient l’empreinte SHA-256 de l’instantané. [Attribution OpenStreetMap](https://www.openstreetmap.org/copyright) · [Licence ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

## Géométrie

- L’axe et la voie des stands proviennent des lignes OSM de l’instantané. Les nœuds d’entrée et de sortie des stands sont communs à la piste. Leur position identifie les raccords géométriques. Les repères de limitation de vitesse aux stands sont à relever séparément.
- Les coordonnées WGS84 sont projetées sur le plan tangent local en mètres, avec X vers l’est et Y vers le nord. Le sens de parcours est horaire. Les segments conservent les sommets source et subdivisent les intervalles jusqu’à un maximum de 5 m. Dans le JSON, chaque paire de points consécutifs donne un segment de calcul. Les entrées `segments` regroupent ces segments par voie source.
- L’abscisse curviligne zéro correspond à la ligne de contrôle estimée, 309 m en amont du repère de départ OSM. Les coupures S1 et S2 utilisent les décalages FIA en amont des virages 4 et 8. Les nœuds de virage sont choisis sur l’axe cartographié, ce qui rend les stations estimées. [Carte FIA du Grand Prix 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Italian%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map%2C%20Pit%20Lane%20Drawing%20and%20Red%20Zones.pdf) · [Décalage des lignes documenté à Monza en 2024](https://www.gt2europeanseries.com/documents/notice/1648/Appendix%2B1%2BMonza.pdf)
- La largeur constante de **11 m** est une estimation au milieu de la plage de 10 à 12 m publiée par l’autodrome. Chaque bord est construit à un décalage perpendiculaire de 5,5 m sur les segments source, avec jonctions en onglet. La courbure signée découle de la variation locale de cap sur la ligne polygonale. [Descriptif de l’autodrome](https://www.monzanet.it/en/circuit/)
- La grille comporte 20 positions synthétiques, espacées de 8 m, avec un décalage latéral de ±2,5 m et la pole à gauche. L’altitude, la largeur et le revêtement de la voie des stands, les vibreurs, les barrières, les dégagements et les zones de freinage restent à relever. Leur représentation dans la définition de circuit utilise une valeur nulle.

## Vérification

L’axe reconstruit mesure **5 793,439 m**, soit **+0,439 m** sur les 5 793 m de la FIA. L’écart compare les longueurs totales et les positions gardent leur précision cartographique. Les **1 298 segments** ont une longueur maximale de **4,991 m**. L’axe et les deux bords forment des boucles continues, sans intersection interne ni croisement entre bords. La voie des stands mesure **741,502 m** d’après les raccords OSM. [Longueur FIA 2024](https://www.fia.com/sites/default/files/decision-document/2024%20Italian%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map%2C%20Pit%20Lane%20Drawing%20and%20Red%20Zones.pdf)

Régénération hors ligne depuis la racine du projet.

```powershell
.\.venv\Scripts\python.exe -m circuit_tools.build_monza
.\.venv\Scripts\python.exe -m pytest circuit_tools/tests
```
