#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -d dist/vendor ]; then web=dist; else web=Curuzu-360; fi

# Keep the public site buildless; commit this generated runtime with its
# editable modules. Draco and the Rust picker load from their existing URLs.
npx --yes esbuild@0.25.12 "$web/stadium-revisao-2026.js" \
  --bundle --format=esm --target=es2022 --minify --legal-comments=inline \
  --alias:three="./$web/vendor/three.module.min.js" \
  '--external:./wasm/*' --outfile="$web/stadium-runtime.js"
