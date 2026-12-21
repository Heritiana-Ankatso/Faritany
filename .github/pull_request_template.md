## What and why

## Checks
- [ ] `npm run typecheck && npm test` (and `cargo test` if the engine changed)
- [ ] Rules touched? Changed in both `packages/rules` and `engine/src/board.rs`, cross-check run
- [ ] `engine/src` touched? `.wasm` rebuilt (`engine/wasm/build.sh`)
- [ ] Files added/moved/removed? `docs/ARCHITECTURE.md` updated
