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
u_ref = max(|u|, 5 m/s)
αf = δ · u / u_ref − atan2(v + lf r, u_ref)
αr = −atan2(v − lr r, u_ref)
Forces latérales demandées = Cf αf et Cr αr
Traction arrière demandée = accélérateur · min(Fmax, Pmax / max(1 m/s, |u|))
Freinage demandé sur terrain plat = min(frein · Bmax, m |u| / h)
```

`h` est le sous-pas d’intégration. Le frein désactive la traction et oppose sa force au sens du déplacement. Il répartit sa demande sur les essieux. Une commande de traction négative entre −0,35 et 0 active le recul et multiplie l’effort par `clamp((6 + u) / 2, 0, 1)`. La régularisation de la vitesse de référence réduit les forces liées au braquage près de l’arrêt. Sur chaque essieu, le vecteur demandé est réduit proportionnellement si sa norme dépasse `μ · charge normale`. La force avant est tournée de `δ` vers le repère de la voiture. [Modèle bicycle dynamique CommonRoad](https://optimal-control-ad-personal-repos-bb7de67c51e7f51ec3bda98b62f32.pages.gitlab.lrz.de/explanations/vehicle_dynamics/db/)

La résultante additionne les deux forces d’essieu, la traînée et le roulement. Le moment de lacet vaut `lf · Fy_avant − lr · Fy_arrière`, avec les deux composantes exprimées dans le repère de la voiture. La traction et le freinage exportés sont les efforts après saturation dans le plan des pneus.

## Intégration et instantanés

```text
du/dt = Fx/m + r v
dv/dt = Fy/m − r u
dr/dt = moment de lacet / inertie
dψ/dt = r
d(position)/dt = rotation(ψ) · (u, v)
```

Chaque pas de 1/60 s comporte quatre sous-pas fixes de 1/240 s. Les forces sont réévaluées à chaque sous-pas. L’intégrateur met à jour les vitesses, puis le cap et la position. La rotation de la vitesse vers le monde utilise le cap au milieu du sous-pas. La vitesse longitudinale peut rester négative pendant le recul et revenir progressivement à zéro lors du freinage. Le temps affiché provient du nombre de pas écoulés.

L’instantané expose les forces à l’état final du pas sous la dernière commande. L’accélération corporelle affichée vaut la résultante divisée par la masse. Les paramètres et états invalides sont rejetés. Le rejeu déterministe est testé sur le même exécutable avec les mêmes conditions et commandes.

## Limites de piste et capteurs

Une piste active fournit deux anneaux de segments issus des bords estimés. Le véhicule est représenté pour ce calcul par un cercle de rayon 2,5 m. À chaque sous-pas, le moteur projette la position tentée sur les segments proches. Il détecte un contact si la distance au point le plus proche est inférieure au rayon ou si le déplacement du centre franchit un segment. La pénétration mesurée est `max(0, rayon − distance)`. La normale pointe vers le côté d’où vient le véhicule.

Au premier contact du pas avec un bord, le véhicule revient à sa dernière pose sûre. Le moteur le décale de 6,5 cm selon la normale si la position est libre. La vitesse après impact vaut `0,72 · (v − (v · n)n)` et devient nulle si le mouvement tangent est inférieur à 0,05 m/s avant amortissement. Le lacet revient à zéro. L’impulsion publiée vaut `m · (v_après − v_tentée)`. Le contact garde son point, sa normale et sa pénétration. En conduite manuelle, les pas se poursuivent après un choc. La touche R permet de dégager la voiture en reculant.

Huit rayons partent du centre à `0°, ±15°, ±45°, ±90°, 180°` par rapport au cap. Leur distance est celle de la première intersection avec un bord à 120 m ou moins. Quand un rayon atteint sa portée sans rencontrer de bord, l’instantané indique une distance de 120 m et un état libre.

## Dégagement en conduite et en course

Le moteur utilise la parité des intersections avec les deux anneaux pour déterminer si le centre de la monoplace est sur l’asphalte. Hors piste, `d` est la distance métrique au segment de bord le plus proche, plafonnée à 8 m. Les lignes restent détectables par les rayons. La pose et les vitesses continuent d’évoluer à 60 Hz quand le centre les franchit. Les exercices de choc et d’évitement utilisent la réponse de barrière décrite ci-dessus.

Le dégagement est une estimation à partir des bords OSM 2024. En définissant `s(x) = t²(3 − 2t)` avec `t = clamp(x, 0, 1)`, le moteur multiplie l’adhérence des pneus par `1 − 0,10 s(d / 1,5) − 0,38 s((d − 2) / 4)` et le roulement par `1 + 0,30 s(d / 1,5) + 4,70 s((d − 2) / 4)`. Une bande proche du bord garde davantage d’adhérence que le terrain meuble. Ces coefficients sont simulés et la nature exacte de l’herbe et du gravier varie selon les portions réelles.

## Pilotage au clavier et à la manette

Le pilotage manuel convertit une demande latérale `A` en angle `atan(A · (empattement + 0,00050 · V²) / max(1, V²))`. La demande à faible vitesse vaut `(11,5 + 9,5 · clamp((30 − V) / 14, 0, 1) + 4,1 · clamp((V − 23) / 13, 0, 1)) · g_rel`. Entre 26 et 68 m/s, elle évolue vers 85 % de la capacité latérale `μN/m` avec l’appui simulé. Ce pourcentage décroît de 85 % à 78 % entre 62 et 79 m/s. Le stick module la demande linéairement après une zone morte de 7,5 %.

Le gain `h = clamp((V − 26) / 42, 0, 1)` amplifie la correction de lacet vers la consigne à haute vitesse. À vitesse intermédiaire, la correction freine la rotation au-delà d’un seuil de lacet estimé à `0,79 · μN / (m · max(4, V))`. Au relâchement, la consigne de lacet et ce seuil reviennent à zéro. Les deux corrections amortissent la dérive au-delà de 0,035 rad. L’angle mécanique atteint au plus 0,42 rad, avec une variation par pas plafonnée entre 0,050 et 0,064 rad selon la vitesse. [Appui et adhérence en courbe, Formula 1](https://www.formula1.com/en/latest/article/f1-explains-downforce-and-why-f1-cars-have-wings-with-mclaren-aero.10xj8CJPz8s7CmwfoyWmCU)

La pression de freinage vise `(0,96 + 0,04 b) μN √(1 − l²) / 30 000`, plafonnée à 1. `μ = 1,65 · g_rel`, `g_rel` associe l’adhérence relative du sol à celle de la gomme, bornée à 1, et `N = 798 · g + appui` est la charge normale estimée. `l` est la part de capacité latérale déjà engagée d’après `max(|rV|, |a_y|)`, bornée à 0,94. Une demande de braquage réserve au moins 0,35 de capacité latérale. Sans consigne de braquage, `b = g_rel · clamp((V − 45) / 32, 0, 1)`. La pression peut monter de `0,105 + 0,09 b` par pas et revient progressivement à zéro après relâchement. Le C++ applique son propre cercle de friction par essieu. La montée en pression est calibrée avec la distance de freinage Brembo à Jeddah. [Fiche de freinage Brembo 2024](https://mediakit.brembo.com/component/phocadownload/category/520-inglese?download=2294%3A02-gp-arabia-saudita-jeddah-corniche-circuit)

## Contacts en course

Le contact entre deux monoplaces utilise deux disques de rayon 1,07 m par voiture, décalés de 1,48 m vers l’avant et l’arrière. Le moteur retient la pénétration la plus profonde, sépare les voitures dans la limite des bords et applique une impulsion normale avec une restitution de 0,10. La réponse modifie les vitesses issues du sous-pas. Les rayons sélectionnent la première intersection avec un bord ou un disque adverse.

## Pilotage autonome de référence

Le pilote de référence suit une trajectoire estimée propre à chaque circuit à 20 Hz. L’optimisation échantillonne l’axe tous les 3 m environ, puis réduit le carré des différences secondes du tracé à deux échelles. Quatre réglages de corridor et de lissage sont combinés à trois modèles de vitesse latérale et trois enveloppes de freinage. La trajectoire retenue produit le meilleur tour lancé parmi les candidats admissibles dans le moteur WebAssembly. Le déplacement latéral de la ligne retenue garde par construction de 2,45 à 2,65 m de marge nominale sur les géométries estimées. Les chronos utilisent la projection sur l’axe OSM. Le calque 2D montre la ligne et les décélérations prévues sur le sec.

La cible est située entre 6,2 et 28 m en aval. Dans le repère centré sur l’essieu arrière, ses coordonnées `(x, y)` donnent la courbure de visée `κ = 2y / (x² + y²)`. La commande ajoute un amortissement de lacet à `atan((empattement + 0,00068 · V²) · κ)`. L’amortissement vaut `0,10 · (V · κ − r)` pour le suivi de trajectoire en piste. [Rapport Pure Pursuit de R. Craig Coulter, Carnegie Mellon](https://publications.ri.cmu.edu/implementation-of-the-pure-pursuit-path-tracking-algorithm)

La vitesse maximale au virage approxime `sqrt(a₀ · g_rel / max(0,0001, |κ_ligne| − k · g_rel))` et se borne entre 5 et 94 m/s. Les valeurs `a₀` et `k` sont sélectionnées pour chaque circuit dans `line-settings.json`. L’enveloppe remonte la piste avec `v_amont² ≤ v_aval² + 2 · g_rel · (12 + k_f v_aval²) · distance`. La vitesse augmente le potentiel de freinage via `k_f`, avec un coefficient retenu de 0,00155 m⁻¹. Le PID module les pédales. Un écart à la trajectoire de 1,85 m en solo ou 2,45 m en course, un écart de cap de 0,55 rad, un contact ou une sortie de plus de 0,10 m engage la récupération à 7 m/s au plus. L’immobilisation du pilote est déclarée après 2,5 s sans progrès à très basse vitesse hors limitation de trafic.

## Allure issue des modèles neuronaux

Le réseau estime la vitesse historique `v`, la fraction d’accélérateur `a` et le score de frein actif `b` à partir de la courbure de piste. Le simulateur prend 30 % de `v · (0,98 + 0,02 · a) · (1 − 0,05 · max(0, b − seuil))` et 70 % de la vitesse calculée par les règles. Le PID calcule la fraction de frein à appliquer.

En suivi normal, le contrôleur borne cette allure entre 89 % et 100 % de la vitesse de référence. L’humidité et les conditions de trafic modulent ensuite la consigne. En récupération ou en cas d’arrêt, il reprend sa cible propre. Le réseau agit sur l’allure. Pure Pursuit assure le braquage et le moteur C++ calcule la dynamique. L’inspecteur affiche chaque correction.

## Signaux de synthèse sonore

Le régime estimé dérive de la vitesse longitudinale, du rayon de roue et du rapport sélectionné. Pour un moteur quatre temps, le cycle tourne à `RPM / 120` et chaque cylindre apporte une impulsion par cycle. Les tables d’ondes de l’admission et de l’échappement combinent les impulsions d’amplitudes et de phases légèrement différentes des deux bancs. Le mixage varie avec le régime et la charge estimée d’après l’accélérateur et l’effort de traction. Le passage de rapport interrompt brièvement le couple sonore, et le lever de pied à haut régime peut déclencher une impulsion d’échappement.

Le bruit de roulement et le vent croissent avec la vitesse. Le crissement utilise les angles de dérive avant et arrière du modèle bicycle et l’effort de freinage publié. Les bruits de contact utilisent la norme de l’impulsion pour le choc et sa composante tangentielle pour le frottement. La surface sonore correspond à l’asphalte du modèle actuel. Ces estimations sont des paramètres du rendu, comme le régime et le rapport affichés dans le cockpit.

## Piste humide et pneumatiques

Chaque zone couvre au plus 220 m le long de l’axe. Son indice d’eau `w` progresse selon `dw/dt = 0,022 × pluie_locale × (1 − w) − drainage × w − 0,016 × max(0, w − 0,62)²`. Le drainage dépend de l’humidité de l’air et du passage des voitures. En mode dynamique, la pluie visée évolue par transitions pseudo-aléatoires toutes les 42 s, puis la pluie effective évolue progressivement. Les scénarios à averses comportent un front mobile entre zones.

Le facteur d’adhérence multiplie la friction de référence par le composé, la température, l’eau et l’usure. L’indice d’eau stagnante vaut `p = clamp((w − 0,20) / 0,80, 0, 1)`. La perte sous l’eau vaut `w × perte_gomme + p × aquaplanage_gomme × clamp((|u| − (47 − 20p)) / 34, 0, 1)²`, avec `u` en m/s. Le coefficient d’aquaplanage est plus élevé sur les slicks. Dans le calcul des forces, un facteur de charge atténue le gain à fort appui. La piste humide accélère le refroidissement. Les pilotes recalculent leur enveloppe de vitesse avec l’adhérence locale.

Le rendu de brume est estimé à partir de l’eau locale publiée par le moteur, de la vitesse longitudinale et de la gomme. Sa densité augmente au-delà de 4 m/s, le centre des nuages s’éloigne des roues avec le temps simulé, et leur alpha décroît avec l’âge. La pluie et la brume de roue utilisent chacune leur indice. Une piste en assèchement peut donc encore produire de la brume.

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

Au départ en gestion automatique, l’indice de choix vaut `max(eau_locale, 0,85 × pluie_locale)` dans la zone de départ. Le composé est Medium en dessous de 0,19, intermédiaire en dessous de 0,67 et pluie au-dessus. La sélection manuelle utilise le composé indiqué par le joueur.

Le nombre de tours de pneus restant avant 76 % d’usure est estimé par `max(0, 0,76 − usure) / (taux × T_tour)`. Le taux combine 86 % de l’estimation précédente et 14 % de l’usure mesurée par seconde depuis la dernière évaluation. Il repart de zéro après un changement de pneus et l’indication requiert un taux supérieur à `0,00006 s⁻¹`. L’usure à l’arrivée est estimée par `usure + min(0,5, taux × T_tour) × tours_restants`.

Un arrêt peut être planifié s’il reste de la distance après l’entrée des stands. Les motifs incluent un dégât d’au moins 24 % sur l’un des composants, 76 % d’usure ou une usure prévue d’au moins 91 % à l’arrivée après observation d’au moins 28 % d’usure. L’estimation du relais permet d’attendre l’entrée suivante si les pneus peuvent encore tenir. Sur une course de trois tours ou plus, chaque voiture vise son premier arrêt entre le premier et l’avant-dernier tour selon son profil simulé et la graine de course.

En course, la tolérance simulée au risque `r ∈ [−1, 1]` déplace les seuils météo. Les seuils de sortie des slicks et de retour sont respectivement `0,19 + 0,055r` et `0,13 + 0,035r`. La préférence pour les pneus pluie bascule autour de `0,56 + 0,14r`, avec une marge différente pour quitter les intermédiaires ou y revenir. En cas d’eau estimée d’au moins 70 % ou d’eau locale d’au moins 75 %, les pneus pluie sont privilégiés. Les gommes restent évaluées à partir des prévisions d’adhérence du moteur. Sur une piste humide et avec des gommes adaptées, le facteur d’allure peut varier de `1 − 0,012` à `1 + 0,012` selon le risque et le glissement simulé.

Pour comparer un et deux arrêts sur le sec, l’agent projette l’usure par relais à partir du taux observé et des coefficients relatifs des slicks `22:16:11`. Il multiplie l’adhérence estimée d’un train neuf par `1 − 0,36 × min(1, usure_finale / 2)`, puis ajoute une pénalité proportionnelle à `max(0, usure_finale − 0,74)²`. Le coût cumule ces pertes, le temps du relais et le passage aux stands. Le second arrêt éventuel est évalué à chaque entrée ultérieure et les recommandations sont recalculées au fil de la course.

Dans l’enchaînement de Jeddah situé entre les stations estimées 2 860 et 3 230 m, le pilote de course borne sa vitesse cible lorsque l’adhérence relative descend sous 0,81. Dans cette zone, la borne en m/s vaut `√(21,5² + 13 × max(0, 3020 − station))` avant l’adaptation habituelle à l’adhérence et au trafic. Le réglage compense les variations de cap successives observées sur la reconstruction 2024.

Pour la grille à vingt, un second enchaînement de Jeddah entre les stations estimées 4 350 et 4 690 m reçoit une marge de freinage dès que l’eau locale dépasse 32 %. La borne vaut `√(17,5² + 8,8 × max(0, 4495 − station))` m/s. L’écart longitudinal estimé est enroulé sur un tour pour reconnaître les retardataires proches.

Le contrôleur de la grille complète vise une distance `d_ref = 7,5 + W × eau × clamp(v / 18, 0, 1) + τ × v + M` en mètres, où `v` est la vitesse longitudinale positive en m/s. `W` vaut 18 m sous faible adhérence et 10 m sinon. `τ` vaut 0,79 s sous faible adhérence ou au-dessus de 30 % d’eau, 0,42 s au freinage, 0,37 s dans les premières secondes et 0,17 s sur les portions dégagées. Au freinage, la marge `M = 0,35 × max(0, v − v_devant)` augmente avec le rapprochement. La borne de suivi en m/s vaut `max(0, v_devant + 0,36 × min(0, a_devant) + 0,62 × (d − d_ref))`. Le contrôleur applique cette borne après l’adaptation de la vitesse libre à l’adhérence, car la vitesse du pilote précédent est déjà simulée sur sa surface.

Pour dépasser, le contrôleur vérifie jusqu’à 245 m de trajectoire à venir et réserve un décalage de 3,3 m par rapport à la ligne de course. Il peut demander le DRS pendant le rapprochement sur une portion estimée dégagée. Il demande aussi l’ERS lorsque la voiture peut accélérer depuis la voie réservée. Le moteur applique ses propres seuils d’activation. La grille à vingt utilise un plancher à 97,4 % de l’allure de référence pour la prévision des quatre profils ONNX, avant l’application de l’adhérence et du trafic.

Les stands suivent un axe OSM lissé, avec des raccordements, des bords et dix emplacements simulés. Le centre d’un box se trouve à 3,75 m de l’axe du côté des garages. La trajectoire d’entrée et celle de sortie interpolent ce décalage par `S(t) = t²(3 − 2t)`, avec `t` borné entre 0 et 1. Le service commence à moins de 2,2 m du repère longitudinal, à moins de 0,90 m du décalage du box et à moins de 0,55 m/s. Les largeurs, les portiques et les emplacements des garages restent estimés. [Origine des tracés](data/circuits/README.md)

La zone de limitation se situe entre les extrémités de l’axe OSM des stands, projetées sur le couloir lissé. La limite commune vaut 80 km/h. Le limiteur cible `80 / 3,6 − 0,65` m/s au plus, puis réduit la consigne selon la courbure et vise huit mètres d’écart face à un véhicule qui suit la même trajectoire ou se réinsère. Une voiture en service libère le passage sur l’axe. Le moteur continue de résoudre les contacts à partir des positions effectives. [Règlement sportif FIA 2024, article 34.7](https://api.fia.com/sites/default/files/fia_2024_formula_1_sporting_regulations_-_issue_7_-_2024-07-31.pdf)

Le raccord estimé de sortie s’étend de 30 m de plus dans le sens de la course et gagne jusqu’à 1,8 m du côté des stands. Le moteur et les vues utilisent ce même couloir. Le limiteur des voitures autonomes conserve le portique de fin comme repère. Pour le joueur, le limiteur et la direction automatique se désengagent 20 m après le dernier box. La physique et le chronométrage utilisent le couloir jusqu’au raccord et les commandes du clavier sont appliquées dès la restitution.

La réinsertion estime le temps au point de convergence par `d / max(9, v)`, avec `d` en mètres, `v` en m/s et des temps en secondes. Pour un véhicule en piste attendu à un instant `T` à la vitesse `v_p`, le créneau est occupé de `T − 0,86 − 0,034 × max(0, v_p − v)` à `T + max(0,60, 12 / max(8, v_p))`. Le pilote vise le premier instant libre en ajustant sa vitesse en amont. Si le créneau est fermé près de la convergence, la limite `√(5 × max(0, d − 3))` lui permet de s’arrêter. Les projections de temps sont recalculées au pas de simulation à partir des instantanés. Le trafic principal adapte son suivi à la voiture qui se réinsère.

La vitesse mesurée dans le jeu vaut `3,6 × hypot(v_x, v_y)` en km/h. Trois pas consécutifs au-delà de 80,05 km/h déclenchent une seule pénalité de 5 s par passage. Ces 5 s sont ajoutées au temps d’arrivée selon la règle simplifiée du jeu. Le limiteur peut être désactivé pour le joueur.

Le limiteur d’approche intervient si la voiture s’engage après l’entrée du couloir, à moins de 3,60 m de son axe et avec un cosinus d’écart de cap d’au moins 0,67. La voiture doit être plus proche de la voie des stands que de l’axe de piste, avec une marge de 0,90 m. Le gain de freinage vaut 0,52 par m/s d’écart à la consigne et le moteur freine au pas fixe. Au clavier, l’automate prend le volant à moins de 2,10 m de l’axe des stands et à au moins 0,50 m hors de la piste principale, après réduction de la vitesse ou à l’approche des boxes.

Pour viser le box du joueur à une distance `d` en mètres, la limite de vitesse d’arrêt au carré vaut `2,7d` pour `d ≤ 20`. Au-delà, elle vaut `54 + 14g(d − 20)`, où `g` désigne l’adhérence de la gomme bornée entre 0,60 et 1. La consigne retient le minimum entre cette limite, la limite des stands, la vitesse admise par la courbure et celle imposée par le trafic. L’approche d’un box occupé suit la loi de file d’attente.

## Sillage et départ

La conduite solo au clavier et les départs de course utilisent le même instant d’extinction `t₀ = round(60 × (3,65 + 0,035 × (round(L) modulo 13))) / 60`, avec `L` en mètres. Un feu supplémentaire s’allume toutes les 0,60 s jusqu’au cinquième. En solo, la commande maintient le frein pendant le compte à rebours. Les chronos de session et du premier tour partent à `t₀`, tandis que les échantillons exportés gardent le temps du moteur et le repère `startTime` en secondes.

Pour une qualification, l’évaluation solo démarre 110 m avant le repère de chronométrage. Le passage à la ligne fixe le début du tour lancé par interpolation entre deux observations du pilote à 20 Hz. Le premier tour complet fournit le chrono après validation des contacts et des sorties. Les résultats sans chrono partent derrière les chronos valides avec l’ordre de saisie comme départage. La simulation de la course repart avec des états physiques initiaux neufs sur les emplacements correspondants.

Sur piste, le sillage d’une voiture est évalué dans son repère, à une distance longitudinale `d ∈ ]3, 65[` m et un écart latéral `y` en mètres. La vitesse longitudinale du suiveur doit atteindre 12 m/s, celle de la voiture de tête 17 m/s et le cosinus de l’écart de cap 0,88. L’intensité estimée vaut `clamp((65 − d)/51, 0, 1) × clamp(1 − |y|/(2,4 + 0,034d), 0, 1)² × clamp((v_tête − 17)/14, 0, 1)`. Le moteur retient la plus forte intensité `w`, réduit la surface de traînée par `1 − 0,17w` et la surface d’appui par `1 − 0,13w`. Ces coefficients sont simulés.

Les cinq feux s’allument toutes les 0,60 s et s’éteignent ensemble à un pas déterministe entre environ 3,65 et 4,07 s. Le temps de réaction mesure le délai depuis l’extinction jusqu’à la première demande d’accélération supérieure à 5 %. Un déplacement de plus de 0,38 m avant l’extinction vaut 5 s de pénalité dans le jeu. La phase de lancement pendant les quatre premières secondes de course applique, pédale de frein relâchée, un facteur de patinage `s = clamp((accélérateur − 0,75)/0,25, 0, 1) × clamp((18 − v_x)/18, 0, 1) × clamp(1,36 − μ, 0,20, 1)`. La force motrice maximale est multipliée par `1 − 0,48s`. Le patinage est un indicateur estimé de départ.

## Pente à Spa-Francorchamps

Le profil d’altitude le long de la piste fournit le gradient horizontal `G = (∂H/∂E, ∂H/∂N)`. Le moteur applique `−mgG / √(1 + |G|²)` dans le repère voiture. La charge normale gravitaire vaut `mg / √(1 + |G|²)`, avant l’appui aérodynamique. Avec frein serré, l’effort disponible compense la descente à l’arrêt dans la limite d’adhérence des pneus. L’altitude et le tangage proviennent du même profil en 3D. Les déplacements et contacts restent intégrés dans le plan horizontal. Les transferts de charge verticaux et le dévers ne sont pas modélisés.

## Diagnostic latéral de Silverstone

Le diagnostic utilise `a_y / 9,80665` pour exprimer l’accélération latérale en g et `F_avant,x sin(δ) + F_avant,y cos(δ) + F_arrière,y` pour l’effort des pneus vers la gauche. Il échantillonne les pointes sur chaque pas physique, interpole les temps de franchissement et ignore les petites variations de signe sous 0,28 g. Le duel du sandbox applique une allure réduite aux deux monoplaces sur cet enchaînement.

## Perception en virage à Jeddah

Les rayons s’arrêtent à leur première intersection avec un bord ou une voiture. Quand l’obstacle apparaît sur un des cinq rayons avant, l’estimation du temps avant impact vaut `d / (v_longitudinale cos θ)` si la vitesse de rapprochement dépasse 0,5 m/s. La vitesse cible descend selon `√(2,2 × max(0, d − 4,3))`, plafonnée à 6,8 m/s pendant l’approche de l’obstacle. Le pilote engage un décalage latéral lorsque la vitesse et le rayon latéral le permettent, puis conserve une cible d’au moins 2,4 m/s pour avancer pendant le contournement. Le moteur C++ applique le frein et le braquage.

## Paramètres du sandbox

Les réglages d’expérience alimentent les mêmes équations. La masse et la puissance remplacent leurs valeurs de référence. Le coefficient de friction nominal vaut `1,65 × multiplicateur` avant l’effet des gommes et de l’eau. Le composé choisi reçoit la température et l’usure réglées au pas zéro. La pluie simulée démarre au délai demandé, converge progressivement vers l’intensité cible et remplit les zones par l’équation météo existante. La portée des huit rayons est bornée par la longueur configurée. La fréquence du contrôleur change l’intervalle de maintien des commandes, avec un pas physique de 1/60 s pour chaque réglage.

## Dégâts après impact

Pour le contact retenu du pas physique, la sévérité simulée vaut `s = clamp((|J · n| / m − 2,5) / 17, 0, 1)`, avec l’impulsion `J` en N·s, sa normale unitaire `n` et la masse `m` en kg. La projection de la normale sur le cap permet de calculer les composantes `avant = max(0, −n · cap)`, `arrière = max(0, n · cap)` et `côté = 1 − |n · cap|`. Les incréments valent `s × (0,22 + 0,68 × avant)` pour l’aileron avant, `s × (0,36 + 0,36 × côté)` pour la suspension et `s² × (0,19 + 0,61 × arrière)` pour le groupe moteur. Les dégâts cumulés sont bornés à 1 et repartent de zéro à la réinitialisation.

L’aileron retire `min(0,38, 0,8 × fraction_avant) × dégât_aileron` de l’appui nominal total, sur l’essieu avant. La suspension applique un facteur `1 − 0,42 × dégât_suspension` à l’adhérence des deux essieux. Le groupe moteur applique `1 − 0,68 × dégât_moteur` à la demande de couple aux roues. Ces coefficients de dégâts sont des estimations pour le simulateur.

En conduite et en course, les barrières sont des segments de collision placés au-delà des lignes blanches. Le moteur balaie le disque de la voiture vers ces obstacles. Il calcule la perte d’adhérence et l’augmentation de la résistance au roulement depuis les lignes blanches, avec la loi de dégagement commune aux quatre circuits. La représentation du gravier et de l’asphalte en bord de piste indique le type de surface estimé pour le rendu.

## Réglage, DRS et ERS

Le réglage d’appui `a ∈ [0,84, 1,16]` s’applique à la surface d’appui et multiplie la surface de traînée par `1 + 0,36(a − 1)`. La part du freinage à l’avant se règle entre 50 % et 68 %. Le DRS applique des facteurs de 0,79 à la traînée et 0,88 à l’appui. Il requiert une demande en ligne droite estimée, 24 m/s au minimum, une accélération active et une piste suffisamment sèche. Le frein ferme le DRS.

La batterie démarre à 2,8 MJ sur une capacité estimée de 4 MJ. Le déploiement donne jusqu’à 105 kW et `ΔE = −PΔt`. Le freinage au-dessus de 9 m/s recharge jusqu’à 75 kW proportionnellement à la demande. La stratégie énergétique et les zones DRS sont simplifiées.

Un changement de pneus immobilise la voiture pendant 2,8 s au box. Le remplacement de pneus avec réparation de l’aileron prend 7 s. Si la suspension ou le groupe moteur sont endommagés, le service dure 12 s. À l’arrêt, le moteur réinitialise alors les trois compteurs de dégâts selon une règle simplifiée propre au simulateur.

Sous pluie, la réduction d’eau `d` sur la trajectoire par zone évolue à `dd/dt = 0,020 N w − (0,013 + 0,090 r)d`, où `N` compte les voitures en mouvement proches de la trajectoire, `w` est l’eau hors ligne et `r` la pluie locale. `d` reste entre 0 et `0,58w`. L’eau locale appliquée aux pneus vaut `w − dL`. Le coefficient `L` décroît de 1 à 0 à mesure que l’écart à la trajectoire passe de 0 à 2,2 m. Le rendu reprend la différence calculée par le moteur.
