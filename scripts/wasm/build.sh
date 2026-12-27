#!/usr/bin/env sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
if [ -d "$root/dist" ]; then web="$root/dist"; else web="$root/Curuzu-360"; fi
mkdir -p "$web/wasm"
rustc "$root/scripts/wasm/stand_picker.rs" --edition=2021 --crate-type=cdylib \
  --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat \
  -C panic=abort -C strip=symbols -o "$web/wasm/stand-picker.wasm"
chmod 644 "$web/wasm/stand-picker.wasm"
