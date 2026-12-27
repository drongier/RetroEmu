#!/bin/sh
# Recompile l'émulateur pour la page après une modification de src/ :
# tests, compilation en WebAssembly, emballage, puis mise à jour des extraits de code.
#
#   tools/emulateur.sh
#
# Une seule fois avant la première compilation : rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")/.."
(cd wasm && cargo test && cargo build --release --target wasm32-unknown-unknown)
python3 tools/emballe.py noyau \
  "${CARGO_TARGET_DIR:-wasm/target}/wasm32-unknown-unknown/release/retroemu_web.wasm" data/noyau.js \
  "Émulateur RetroEmu compilé en WebAssembly : source dans wasm/"
python3 tools/extraits.py
