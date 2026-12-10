# Faritany: notes for Claude

Faritany is a dots-and-territory game on squared paper. This repo holds the rules core
(TypeScript), a Rust engine (also built to WebAssembly), the web/Android app and study
material. **Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** (one-page map); read
[docs/rules.md](docs/rules.md) only for rules questions. Do not scan the whole repo.

## Commands (repo root)
- `npm ci` once; `npm test` (vitest: rules, study, web); `npm run typecheck`; `npm run build`; `npm run dev`.
- Engine: `cargo test --release --manifest-path engine/Cargo.toml`.
- Rules cross-check (run after any rules change, TS or Rust):
  `cargo run --release --manifest-path engine/Cargo.toml -- randgames 2000 1 | node --experimental-strip-types engine/tools/crosscheck.ts`
- CI (`.github/workflows/ci.yml`) runs all of the above; run the relevant ones before pushing.

## Rules of the house
- **Two implementations of the rules**: `packages/rules` (TS, the referee) and `engine/src/board.rs`.
  A rules change goes in both, then run the cross-check. Rule decisions belong to the owner
  (see "Decided" in docs/rules.md): never change a rule on your own, ask.
- **The `.wasm` is committed**: after changing anything in `engine/src`, run `engine/wasm/build.sh`
  (needs the `wasm32-unknown-unknown` target) and commit `faritany_engine.wasm` + `source.sha256`.
- UI text is bilingual (en/fr): every new string goes in `apps/web/src/i18n.ts` (or `CONTENT` in
  `learn.ts` for lessons) in both languages.
- Board points are indices `y * width + x` everywhere (TS, Rust, protocol, game records).
- Android releases are manual (Actions > Android release); never touch `signing.sha256`.
- Owner writes English and French; answer plainly in the language used.

## Keeping the map current
If a change adds, moves, renames or deletes a file or folder, or changes how pieces connect,
update `docs/ARCHITECTURE.md` in the same PR (one line per file is enough).
`npm run check-map` fails if a source file is missing from it, and CI runs it.
Keep this file and ARCHITECTURE.md short: link to READMEs instead of copying them.
