# Physique de la monoplace · Phase 3

Le moteur natif simule une monoplace générique sur un plan. `SimulationEngine` possède l’état et publie un instantané en unités SI à 60 Hz. En coordonnées monde, X désigne l’est et Y le nord sur le circuit de Monza. Dans le repère de la voiture, X pointe vers l’avant et Y vers la gauche. Les angles et le lacet positifs tournent vers la gauche.

## Configuration

Les paramètres de `VehicleConfig` sont des estimations génériques, modifiables ensemble à la construction du moteur.

| Paramètre | Valeur initiale |
| --- | --- |
| Masse et inertie de lacet | 798 kg et 1 200 kg·m² |
| Distances du centre de gravité aux essieux avant et arrière | 1,75 m et 1,85 m |
| Raideurs latérales avant et arrière | 105 000 et 120 000 N/rad |
| Frottement maximal | Coefficient 1,65 sur sol sec |
| Surfaces aérodynamiques équivalentes | 1,08 m² de traînée et 3,0 m² d’appui |
| Densité de l’air et coefficient de roulement | 1,225 kg/m³ et 0,015 |
| Traction arrière et puissance maximales aux roues | 13 000 N et 550 kW |
| Freinage demandé | 30 000 N au maximum, 58 % à l’avant |
| Angle maximal aux roues avant | 0,42 rad |

## Forces

`u` et `v` sont les composantes de la vitesse dans le repère du véhicule, `V = hypot(u, v)`, `r` le taux de lacet, `lf` et `lr` les distances aux essieux. `δ` est l’angle de braquage.

```text
Pression dynamique q = 0,5 ρ V²
Traînée               = −0,5 ρ CdA V (u, v)
Appui                 = q ClA
Charge normale totale = m g + appui
Charge avant          = charge totale · lr / (lf + lr)
Charge arrière        = charge totale − charge avant
Roulement             = −Crr · charge totale · (u, v) / max(1 m/s, V)
```

Les surfaces `CdA` et `ClA` combinent une surface de référence et le coefficient correspondant. La traînée s’oppose à la vitesse. L’appui accroît la réserve d’adhérence. Sa répartition suit l’équilibre statique. La résistance au roulement décroît sous 1 m/s pour garder une réponse continue à l’arrêt. [Équation de traînée NASA](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) · [Équation de portance NASA](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-to-drag-ratio/)

```text
u_ref = max(u, 5 m/s)
αf = δ · u / u_ref − atan2(v + lf r, u_ref)
αr = −atan2(v − lr r, u_ref)
Forces latérales demandées = Cf αf et Cr αr
Traction arrière demandée = accélérateur · min(Fmax, Pmax / max(1 m/s, u))
Freinage demandé = min(frein · Bmax, m u / h)
```

`h` est le sous-pas d’intégration. Le frein désactive la traction et répartit sa demande sur les essieux. La régularisation de l’angle de dérive et de la vitesse de référence réduit les forces liées au braquage près de l’arrêt. Sur chaque essieu, le vecteur demandé est réduit proportionnellement si sa norme dépasse `μ · charge normale`. La force avant est tournée de `δ` vers le repère de la voiture. [Modèle bicycle dynamique CommonRoad](https://optimal-control-ad-personal-repos-bb7de67c51e7f51ec3bda98b62f32.pages.gitlab.lrz.de/explanations/vehicle_dynamics/db/)

La résultante additionne les deux forces d’essieu, la traînée et le roulement. Le moment de lacet vaut `lf · Fy_avant − lr · Fy_arrière`, avec les deux composantes exprimées dans le repère de la voiture. La traction et le freinage exportés sont les efforts après saturation dans le plan des pneus.

## Intégration et instantanés

```text
du/dt = Fx/m + r v
dv/dt = Fy/m − r u
dr/dt = moment de lacet / inertie
dψ/dt = r
d(position)/dt = rotation(ψ) · (u, v)
```

Chaque pas de 1/60 s comporte quatre sous-pas fixes de 1/240 s. Les forces sont réévaluées à chaque sous-pas. L’intégrateur met à jour les vitesses, puis le cap et la position. La rotation de la vitesse vers le monde utilise le cap au milieu du sous-pas. La vitesse longitudinale est bornée à zéro puisque ce modèle représente la marche avant. Le temps affiché provient du nombre de pas écoulés.

L’instantané expose les forces à l’état final du pas sous la dernière commande. L’accélération corporelle affichée vaut la résultante divisée par la masse. Les paramètres et états invalides sont rejetés. Le rejeu déterministe est testé sur le même exécutable avec les mêmes conditions et commandes.

## Périmètre et essai Monza

La géométrie de Monza fixe la pose initiale de l’essai natif. Le cap suit la corde formée par la position de départ et celle située 100 m en aval. Les commandes enchaînent six secondes d’accélération et quatre secondes de freinage. La comparaison géométrique est calculée après la simulation sur le centre de la voiture.

Le modèle utilise un sol plan, des coefficients fixes, une enveloppe de puissance aux roues et un essieu par point de contact. La transmission détaillée, le régime moteur, l’usure, la température, le carburant, le transfert de charge, le relief, les collisions et les limites physiques du tracé relèvent des extensions prévues. Les mesures de l’essai sont des résultats simulés pour cette configuration générique.
