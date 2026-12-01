# F1 Neural Racing Simulator

J’ai vraiment eu le plaisir de concevoir ce projet. J’ai beaucoup aimé chaque partie que j’ai développée, mais ce qui sera le plus intéressant, notamment en lien avec le cours, sera l’onglet « Entraînement NEAT ». Il permet de lancer un entraînement par population sur une piste et de visualiser l’IA en train d’apprendre. C’est très intéressant de voir toutes les erreurs commises par l’IA et de constater comment elle apprend progressivement, génération après génération. En cliquant sur « diagnostique » tu peux visualiser les 8 capteurs et les vecteur forces.

## presentation

Pour ce que j’ai fait, j’ai conçu un jeu qui simule une course de F1, avec tout le roster des pilotes présents sur la grille et toutes les pistes du championnat de la saison 2024. L’idée était d’entraîner chaque pilote sur le style de conduite du vrai pilote, ce qui a été vraiment challenging, puisque les données disponibles n’étaient pas très intéressantes. J’utilisé Codex et son nouveau modèle 6.2 Sol.

Passionné par le sport, j’ai essayé de perfectionner le jeu. J’ai ajouté pas mal de petits détails, par exemple la caméra et les stratégies du pit stop. Ayant aussi joué au jeu officiel de F1, j’ai pu comparer un peu les fonctionnalités et essayer de les introduire dans mon propre jeu.

Pour les défis que j’ai rencontrés, j’avais eu des difficultés à régler le pilotage au clavier. C’était vraiment impossible de conduire : il fallait être précis pour savoir quand freiner, tourner ou éviter de se crasher contre la barrière. Après plusieurs petites modifications, j’ai perdu un peu de réalisme avec le drag, mais ça marche très bien.

Dans les premières versions du projet, je n’avais que 4 pistes : Monza, Spa, Jeddah et Silverstone, mes pistes préférées, avec les pilotes Verstappen, Hamilton, Leclerc et Norris. Petit à petit, comme mon projet évoluait, j’ai ajouté plus de pilotes et de pistes, ce qui m’a pris beaucoup de temps.

Dans les versions précédentes, le jeu était en 2D. Ce qui était difficile pour moi, c’était d’introduire la 3D dans le jeu. J’ai dû chercher des images de pistes et des environnements autour de la piste pour apporter du réalisme. Par exemple, le circuit de Monaco était juste un chemin gris qui passait par un plan vert, et c’était tout. Mais maintenant, c’est vraiment beau à voir. J’ai ajouté les bâtiments autour de la piste, le port à côté, même le tunnel. Je suis vraiment fier de tout ce que j’ai conçu, mais cette partie-là un peu plus.

Cela a été un véritable défi, notamment parce que les données disponibles n’étaient pas très intéressantes ni suffisamment précises. Après plusieurs petites corrections et des heures de testing, je dirais que je suis ravi du résultat final.

## comparaison avec des anciennes versions

<img width="1280" height="900" alt="phase-01-qualifications-recapture" src="https://github.com/user-attachments/assets/6e86d7d6-1809-4ce4-8365-25236ef2df39" />

Pour cette version, la course est effectuée en backend. Dans l’image, se trouvent les résultats de chaque pilote sur la piste de Monza.

<img width="1280" height="900" alt="phase-04-premiere-monoplace-wasm" src="https://github.com/user-attachments/assets/0d3c8d2f-ad12-4824-9742-0e7c9a822d7b" />

Première version avec une simulation 2D et la possibilité de conduire avec le clavier.

<img width="1280" height="900" alt="phase-06-pilote-autonome" src="https://github.com/user-attachments/assets/0d4b028d-ce46-4614-a9e9-c5ebcb6722c0" />

Première version avec un pilote autonome entraîné sur les données réelles de son homologue.

<img width="1280" height="900" alt="phase-08-vue-aerienne" src="https://github.com/user-attachments/assets/4a9339cf-cd13-4058-9528-e529b0280082" />
<img width="1280" height="900" alt="phase-08-premier-cockpit" src="https://github.com/user-attachments/assets/fea8f03e-989f-4d34-8b24-6b27a9115348" />

Première version avec la 3D, une vue aérienne et une vue cockpit.
