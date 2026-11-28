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

## Limites de piste et capteurs

Une piste active fournit deux anneaux de segments issus des bords estimés. Le véhicule est représenté pour ce calcul par un cercle de rayon 2,5 m. À chaque sous-pas, le moteur projette la position tentée sur les segments proches. Il détecte un contact si la distance au point le plus proche est inférieure au rayon ou si le déplacement du centre franchit un segment. La pénétration mesurée est `max(0, rayon − distance)`. La normale pointe vers le côté d’où vient le véhicule.

Au premier contact dans le pas, le véhicule revient à la pose précédant ce sous-pas et ses vitesses deviennent nulles. L’impulsion linéaire signalée en coordonnées monde vaut `−m · v_tentée`. L’instantané conserve le point, la normale, la pénétration et le nombre de pas avec contact. Les forces de pneu et l’accélération publiées décrivent l’effort disponible à la pose finale sous la dernière commande. L’impulsion est une mesure distincte. Ce modèle d’arrêt s’applique aux bords estimés, avec un seul véhicule et sans rebond.

Huit rayons partent du centre à `0°, ±15°, ±45°, ±90°, 180°` par rapport au cap. Leur distance est celle de la première intersection avec un bord à 120 m ou moins. Quand un rayon atteint sa portée sans rencontrer de bord, l’instantané indique une distance de 120 m et un état libre.

## Contacts en course

Le contact entre deux monoplaces utilise deux disques de rayon 1,07 m par voiture, décalés de 1,48 m vers l’avant et l’arrière. Le moteur retient la pénétration la plus profonde, sépare les voitures dans la limite des bords et applique une impulsion normale avec une restitution de 0,10. La réponse modifie les vitesses issues du sous-pas. Les rayons sélectionnent la première intersection avec un bord ou un disque adverse.

## Pilotage autonome de référence

Le pilote de référence suit l’axe du circuit à 20 Hz. Le point visé est échantillonné entre 6,2 et 16,5 m en aval de la projection sur l’axe, selon la vitesse. Exprimé dans le repère centré sur l’essieu arrière, ce point a pour coordonnées `(x, y)`. Pure Pursuit commande la courbure `2y / (x² + y²)`. Le modèle transforme cette courbure en angle par `atan(L_eff · courbure)`, avec `L_eff = empattement + 0,00068 · vitesse²` pour compenser le sous-virage nominal. [Rapport Pure Pursuit de R. Craig Coulter, Carnegie Mellon](https://publications.ri.cmu.edu/implementation-of-the-pure-pursuit-path-tracking-algorithm)

La vitesse cible provient de `sqrt(6 m/s² / |courbure de piste|)`, bornée entre 6 et 62 m/s. Le calcul remonte le tracé de sorte que `v_amont² ≤ v_aval² + 2 · 5 m/s² · distance`. Le PID de vitesse module les pédales selon l’écart à la cible, son intégrale bornée et l’accélération mesurée filtrée. Les gains sont calibrés pour la monoplace générique sur sol plan. Les chronos résultent du suivi conservateur de l’axe et des courbures cartographiques.

Au-delà de 1,65 m d’écart latéral ou 0,55 rad d’erreur de cap, ainsi qu’après un contact observé, la récupération fixe une distance de visée de 6,2 m et limite la vitesse cible à 7 m/s. Le pilote se déclare immobilisé après 2,5 s sans progression à très basse vitesse. La récupération fait avancer la monoplace vers l’axe avec les mêmes forces et collisions.

## Allure issue des modèles neuronaux

Le réseau estime la vitesse historique `v`, la fraction d’accélérateur `a` et le score de frein actif `b` à partir de la courbure de piste. L’allure demandée dans le simulateur vaut `0,68 · v · (0,90 + 0,10 · a) · (1 − 0,22 · max(0, b − seuil))`. Le facteur 0,68 adapte le rythme historique à la voiture générique. Le score de frein agit sur la vitesse cible, et le PID calcule la fraction de frein à appliquer.

En suivi normal, le contrôleur peut limiter cette allure à l’intervalle de 70 % à 100 % de la vitesse calculée par les règles de référence. En récupération ou en cas d’arrêt, il reprend sa cible propre. Le réseau agit sur l’allure. Pure Pursuit assure le braquage et le moteur C++ calcule la dynamique. L’inspecteur affiche chaque correction.

## Signaux de synthèse sonore

Le régime estimé dérive de la vitesse longitudinale, du rayon de roue et du rapport sélectionné. Un ralenti dépendant de l’accélérateur évite une fréquence nulle à faible vitesse. Pour un moteur quatre temps, les impulsions sont modélisées à `RPM × cylindres / 120`. Les profils V8 et V10 modulent leurs harmoniques avec le régime et la charge estimée à partir de l’accélérateur et de l’effort de traction.

Le bruit de roulement et le vent croissent avec la vitesse. Le crissement utilise les angles de dérive avant et arrière du modèle bicycle et l’effort de freinage publié. Les bruits de contact utilisent la norme de l’impulsion pour le choc et sa composante tangentielle pour le frottement. La surface sonore correspond à l’asphalte du modèle actuel. Ces estimations sont des paramètres du rendu, comme le régime et le rapport affichés dans le cockpit.

## Piste humide et pneumatiques

Chaque zone couvre au plus 220 m le long de l’axe. Son indice d’eau `w` progresse selon `dw/dt = 0,022 × pluie_locale × (1 − w) − drainage × w`. Le drainage dépend de l’humidité de l’air et du passage des voitures. En mode dynamique, la pluie visée évolue par transitions pseudo-aléatoires toutes les 42 s, puis la pluie effective évolue progressivement. Les scénarios à averses comportent un front mobile entre zones.

Le facteur d’adhérence multiplie la friction de référence par le composé, la température, l’humidité et l’usure. La perte sous l’eau est approximée par `w × (perte_gomme + aquaplanage_gomme × clamp((v − 28) / 42, 0, 1))`, avec `v` en m/s. Dans le calcul des forces, un facteur de charge atténue aussi le gain à fort appui. L’échauffement dépend de la vitesse, du glissement et des pédales. La piste humide accélère le refroidissement. L’usure croît avec la distance et le travail des pneus. Les pilotes utilisent la racine carrée du facteur d’adhérence pour modérer leur allure.

| Composé | Adhérence nominale relative | Température optimale | Perte liée à l’eau avant l’effet de la vitesse |
| --- | ---: | ---: | ---: |
| Tendre | 1,06 | 96 °C | 0,60 |
| Medium | 1,00 | 90 °C | 0,57 |
| Dur | 0,95 | 88 °C | 0,55 |
| Intermédiaire | 0,97 | 72 °C | 0,24 |
| Pluie | 0,91 | 65 °C | 0,09 |

## Périmètre et essai Monza

La géométrie de Monza fixe la pose initiale de l’essai natif. Le cap suit la corde formée par la position de départ et celle située 100 m en aval. Les commandes enchaînent six secondes d’accélération et quatre secondes de freinage. La comparaison géométrique est calculée après la simulation sur le centre de la voiture.

Le modèle de référence utilise une enveloppe de puissance aux roues et deux essieux agrégés. La piste avec collisions est active dans le navigateur. L’essai natif de référence reste en plan libre et horizontal pour isoler le modèle de la monoplace.

## Stratégie et stands

Le coût compare les temps estimés jusqu’à deux tours. Pour chaque fraction de tour, la perte attribuée à l’adhérence relative `μ` vaut `0,68 × T_tour × (1 / √μ − 1)`. Le modèle C++ fournit `μ` pour le train actuel et chaque train neuf à 42 m/s. La prévision mélange 74 % d’eau moyenne et 26 % d’eau locale, puis ajoute une extrapolation sur 25 s bornée à ±14 points. L’usure, la dérive, les gains ou pertes d’allure et le trafic proche ajoutent des corrections heuristiques. L’option d’arrêt ajoute le temps de traversée estimé, 2,8 s de service et une marge de 2,5 s. La décision s’engage à l’approche de l’entrée lorsqu’il reste au moins 0,12 tour après celle-ci.

Les stands suivent l’axe OSM 2024 lissé, avec des raccordements, des bords et quatre emplacements simulés. La cible de la voie reste sous 80 km/h, diminue selon la courbure et laisse huit mètres au véhicule qui précède. Le service commence près de l’emplacement à moins de 0,55 m/s, immobilise la voiture pendant 168 pas à 60 Hz, puis remplace le train de pneus. Les largeurs, la limitation commune et les emplacements sont des hypothèses de simulation.

## Pente à Spa-Francorchamps

Le profil d’altitude le long de la piste fournit le gradient horizontal `G = (∂H/∂E, ∂H/∂N)`. Le moteur applique `−mgG / √(1 + |G|²)` dans le repère voiture. La charge normale gravitaire vaut `mg / √(1 + |G|²)`, avant l’appui aérodynamique. Avec frein serré, l’effort disponible compense la descente à l’arrêt dans la limite d’adhérence des pneus. L’altitude et le tangage proviennent du même profil en 3D. Les déplacements et contacts restent intégrés dans le plan horizontal. Les transferts de charge verticaux et le dévers ne sont pas modélisés.

## Diagnostic latéral de Silverstone

Le diagnostic utilise `a_y / 9,80665` pour exprimer l’accélération latérale en g et `F_avant,x sin(δ) + F_avant,y cos(δ) + F_arrière,y` pour l’effort des pneus vers la gauche. Il échantillonne les pointes sur chaque pas physique, interpole les temps de franchissement et ignore les petites variations de signe sous 0,28 g. Le pilote de référence planifie son allure avec une cible de 6 m/s² dans les courbes. Ses résultats décrivent l’exercice du simulateur avec ces réglages.

## Perception en virage à Jeddah

Les rayons s’arrêtent à leur première intersection avec un bord ou une voiture. Quand l’obstacle apparaît sur un des cinq rayons avant, l’estimation du temps avant impact vaut `d / (v_longitudinale cos θ)` si la vitesse de rapprochement dépasse 0,5 m/s. La vitesse cible descend selon `√(2,2 × max(0, d − 5))`, plafonnée à 6,8 m/s pendant l’approche de l’obstacle. Le pilote engage un décalage latéral lorsque la vitesse et le rayon latéral le permettent. Le frein et le braquage restent appliqués par le moteur C++.

## Paramètres du sandbox

Les réglages d’expérience alimentent les mêmes équations. La masse et la puissance remplacent leurs valeurs de référence. Le coefficient de friction nominal vaut `1,65 × multiplicateur` avant l’effet des gommes et de l’eau. Le composé choisi reçoit la température et l’usure réglées au pas zéro. La pluie simulée démarre au délai demandé, converge progressivement vers l’intensité cible et remplit les zones par l’équation météo existante. La portée des huit rayons est bornée par la longueur configurée. La fréquence du contrôleur change l’intervalle de maintien des commandes, avec un pas physique de 1/60 s pour chaque réglage.
