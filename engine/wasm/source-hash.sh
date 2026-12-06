#!/bin/sh
# Hash of the engine sources the .wasm is built from (Cargo files and src/).
cd "$(dirname "$0")/.."
find Cargo.toml Cargo.lock src -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -d' ' -f1
