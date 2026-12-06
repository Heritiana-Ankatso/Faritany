#!/bin/sh
# Build engine/wasm/faritany_engine.wasm, the engine for the web app.
# Needs the wasm32-unknown-unknown target (rustup target add wasm32-unknown-unknown)
# and its linker; RUSTFLAGS and CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER from
# the environment are used as they are. Then records the hash of the engine's
# sources, which CI compares to catch a .wasm left out of date.
set -e
cd "$(dirname "$0")/.."
cargo rustc --release --lib --target wasm32-unknown-unknown --crate-type cdylib -- -C strip=symbols
cp target/wasm32-unknown-unknown/release/faritany_engine.wasm wasm/
sh wasm/source-hash.sh > wasm/source.sha256
ls -l wasm/faritany_engine.wasm
