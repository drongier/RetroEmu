# Site de RetroEmu

Page de présentation de la Game Boy DMG-01 : modèle 3D coté, du boîtier aux bascules du processeur, piloté par le cœur de RetroEmu compilé en WebAssembly.

Ouvrir `index.html` suffit, sans serveur ni connexion. Les polices et three.js sont dans le dossier.

La version en ligne ne diffère que d'une ligne : elle charge three.js depuis cdnjs, avec contrôle d'empreinte, au lieu de `js/three.min.js`.

## Contenu

| Chemin | Rôle |
|---|---|
| `index.html` | Textes, tableaux et extraits de code |
| `css/site.css`, `css/polices.css` | Mise en page ; Barlow, Barlow Semi Condensed et Overpass Mono intégrées |
| `js/page.js` | Chargement, horloge, clavier, thème, liens entre les parties |
| `js/scene.js` | Vues, caméra, animations, repères, pointage |
| `js/rendu.js`, `js/textures.js` | Matières, éclairage, circuits imprimés, dalle LCD |
| `js/puce3d.js` | Plan de la puce : cellules, liaisons, bascules allumées |
| `js/instruments.js` | Relevés en direct : bus, balayage, espace d'adressage, instructions, VRAM |
| `js/machine.js` | Lien avec l'émulateur : horloge, registres, traces d'accès |
| `js/lexique.js` | Désassemblage et noms des registres |
| `js/donnees.js` | Ouverture des paquets de `data/` |
| `data/` | Paquets générés : modèle, puce, cuivre, émulateur, ROM |
| `wasm/` | Interface entre `src/` et la page ; compile les sources du projet telles quelles |
| `rom/` | Cartouche de mesure MIRE 01, son assembleur et le dessin de ses écrans |
| `tools/` | Générateurs des paquets et des extraits |

## Régénérer

Après une modification de `src/` :

```sh
rustup target add wasm32-unknown-unknown   # une seule fois
site/tools/emulateur.sh                    # tests, compilation, emballage, extraits
```

Sans recompiler, `python3 site/tools/extraits.py` recopie dans la page les extraits de `src/` et les nombres de lignes. Avec `--verifie`, il échoue si la page n'est plus à jour.

Les commandes suivantes se lancent depuis `site/`. `$T` est un dossier de travail hors du dépôt.

```sh
# Cartouche de mesure
python3 rom/dessin.py $T/rom
python3 rom/asm.py rom/mire.asm $T/rom $T/mire.gb
python3 tools/emballe.py rom $T/mire.gb data/rom.js "Cartouche de mesure MIRE 01 : source dans rom/mire.asm"

# Plan de la puce, depuis une copie de github.com/msinger/dmg-schematics
python3 -I tools/puce.py dmg-schematics data/puce.js $T/plots.json

# Cuivre de la carte mère, depuis github.com/Gekkio/gb-schematics
python3 -I tools/carte.py DMG-CPU-06.svg data/carte.js

# Modèle 3D : Blender 3.1, plots.json dans $T, polices Barlow et B612 Mono (.ttf) dans $T/../fonts
tools/modele.sh $T data/modele.js
```

Après l'une d'elles, `tools/extraits.py` met à jour la taille des paquets dans `js/page.js`.

## Exactitude

- **Relevé** : cotes du boîtier, tracé du cuivre de la carte mère, cellules et liaisons de la puce.
- **Reconstitué d'après photographies** : composants passifs, carte écran, convertisseur, circuit de la cartouche.
- **Indicatif** : grille de connexion et fils d'or du boîtier de la puce, largeur des liaisons, ordre des bits dans les matrices de HRAM et d'OAM.
- **Écarts de l'émulateur** : listés dans la page, section « Écarts avec le matériel ».

## Sources et licences

| Source | Usage | Licence |
|---|---|---|
| [Gekkio, gb-schematics](https://github.com/Gekkio/gb-schematics) | `data/carte.js`, contour des cartes | CC BY 4.0, données converties et simplifiées |
| [Michael Singer, dmg-schematics](https://github.com/msinger/dmg-schematics) | `data/puce.js` | CC BY-SA 4.0, qui s'applique aussi à ce fichier |
| [Furrtek, DMG-CPU-Inside](https://github.com/furrtek/DMG-CPU-Inside) | Relevé d'origine, repris par le précédent | CC BY-SA 4.0 |
| [Game Boy hardware database](https://gbhwdb.gekkio.fi/) | Photographies de référence, non reproduites | |
| [Pan Docs](https://gbdev.io/pandocs/) | Comportement du matériel | |
| [three.js r160](https://github.com/mrdoob/three.js) | `js/three.min.js` | MIT |
| Barlow, Barlow Semi Condensed | `css/polices.css`, marquages du modèle | OFL 1.1 |
| Overpass Mono | `css/polices.css` | OFL 1.1 |
| B612 Mono | Marquage des circuits du modèle | OFL 1.1 |

Les textes des licences sont dans `licences/`. Game Boy est une marque de Nintendo ; ce projet n'a aucun lien avec Nintendo ni Sharp.
