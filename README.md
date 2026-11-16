**Documentation**

- PanDoc : https://gbdev.io/pandocs/About.html
- GB ProgMan doc : https://ia903208.us.archive.org/9/items/GameBoyProgManVer1.1/GameBoyProgManVer1.1.pdf

**Dashboard de debug (hors évaluation)**

Un tableau de bord egui (onglets CPU, PPU, APU, Cartouche) pour voir l'émulateur tourner. Il n'est pas compilé par `cargo build` : il faut l'activer.

```sh
cargo run --release --features dashboard --bin dashboard -- chemin/vers/jeu.gb
```

Clavier : flèches, X = A, Z = B, Entrée = Start, Retour arrière = Select, P = pause, N = une instruction.
