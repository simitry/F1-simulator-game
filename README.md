# F1 Neural Racing Simulator

Socle local d’un simulateur de course autonome pour navigateur. La phase 0 prépare React, TypeScript, C++17 et Python. L’essai FastF1 porte sur les qualifications de Monza 2024.

## Prérequis

| Outil | Version attendue |
| --- | --- |
| Git | Git 2.x |
| Node.js et npm | Node.js 24 LTS recommandé. Vite accepte Node.js 20.19+ sur la branche 20, ou 22.12+. npm est fourni par Node.js. |
| Python | Python 3.12 recommandé pour l’environnement local. |
| CMake et compilateur C++ | CMake 3.20 ou plus récent. Compilateur avec bibliothèque standard C++17. |
| Emscripten | SDK à vérifier à l’initialisation et à configurer pour la compilation WebAssembly en phase 4. |

Références des prérequis du navigateur et de la collecte. [Vite](https://vite.dev/guide/) · [Node.js](https://nodejs.org/en/about/previous-releases) · [FastF1](https://pypi.org/project/fastf1/)

## Lancement sur Windows

Les commandes suivantes partent de la racine du dépôt dans PowerShell.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Ouvrir l’adresse locale affichée par Vite. Pour vérifier et compiler le frontend, lancer `npm.cmd --prefix frontend test` et `npm.cmd --prefix frontend run build`.

La page affiche le graphique et les chronos du dernier relevé OpenF1 complet présent dans `reports/local/monza-openf1/`. Sur un nouveau poste, générer le relevé avec la commande OpenF1 ci-dessous, puis démarrer ou redémarrer Vite.

### C++17

Avec Visual Studio Build Tools et la charge de travail C++ pour Windows.

```powershell
cmake -S simulation_core -B build/native
cmake --build build/native --config Release
ctest --test-dir build/native -C Release --output-on-failure
```

Sur le poste initialisé, la variante suivante réutilise le compilateur LLVM-MinGW portable et les exécutables du SDK Android.

```powershell
$toolBin = (Resolve-Path 'build/toolchain/llvm-mingw-20261117-ucrt-x86_64/bin').Path
$cmakeBin = Join-Path $env:LOCALAPPDATA 'Android/Sdk/cmake/3.22.1/bin'
$env:Path = "$toolBin;$cmakeBin;$env:Path"
$compiler = (Join-Path $toolBin 'clang++.exe').Replace('\', '/')
cmake -S simulation_core -B build/windows -G Ninja "-DCMAKE_CXX_COMPILER:FILEPATH=$compiler" -DCMAKE_BUILD_TYPE=Release
cmake --build build/windows
ctest --test-dir build/windows --output-on-failure
```

Documentation d’installation. [CMake](https://cmake.org/download/) · [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) · [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261117) · [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html)

### Python et essai Monza

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ai_training/requirements.txt
.\.venv\Scripts\python.exe -m pytest ai_training/tests
.\.venv\Scripts\python.exe -m ai_training.collection.collect_monza
```

La première collecte nécessite Internet. Chaque exécution atteignant la phase d’export crée un dossier horodaté dans `reports/local/monza/` avec un récapitulatif JSON, les CSV disponibles par pilote et un graphique PNG si au moins un tour est exploitable. Le code de sortie vaut 0 lorsque les quatre pilotes ont été collectés et 1 lorsque la collecte est incomplète. Les options `--cache` et `--output` permettent de changer les dossiers. Le cache par défaut se trouve dans `data/raw/fastf1/`.

L’archive de télémétrie utilisée par FastF1 nécessite un abonnement F1 TV Access ou supérieur. L’exercice graphique peut être reproduit depuis l’archive gratuite OpenF1 avec la commande suivante. Le PNG et son récapitulatif sont enregistrés dans `reports/local/monza-openf1/`. [Authentification FastF1](https://github.com/theOehrly/Fast-F1/blob/v3.9.2/docs/api_reference/accounts_auth.rst) · [API OpenF1](https://openf1.org/docs/)

```powershell
.\.venv\Scripts\python.exe -m experiments.plot_monza_openf1
```

## Documentation

- [Cahier des charges](PROJECT_SPEC.md)
- [Règles du dépôt](AGENTS.md)
- [Architecture](ARCHITECTURE.md)
- [Feuille de route](ROADMAP.md)
- [Progression et vérifications](PROGRESS.md)
- [Sources et provenance](DATA_SOURCES.md)
