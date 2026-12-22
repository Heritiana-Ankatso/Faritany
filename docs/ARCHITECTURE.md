# Architecture map

Short on purpose. For details follow the links; for rules see [rules.md](rules.md).
Points are indices `y * width + x`. Players: 1 Blue (moves first), 2 Red.

## Big picture

```
packages/rules (TS referee) <── apps/web (UI) ──> engine/wasm (Rust engine as WebAssembly, in Web Workers)
        ▲                           │                        ▲
        │ crosscheck / match        └─ Capacitor ─> apps/web/android (APK)
engine/src (Rust: rules + MCTS + tactics, same code → native binary and .wasm)
packages/study (TS): analysis tools that produce docs/lessons data
```

npm workspaces: `packages/*`, `apps/*`. The engine is a separate Cargo crate (no dependencies).

## packages/rules: the rules core
`src/index.ts` (~250 lines, no deps): `newGame`, `play`, `isLegal`, `score`, `winner`,
`requestStop`, `replay`; types `Game`, `Options` (size, `captureAgain`, `start`), `Player`.
Immutable: `play` returns a new `Game`. Tests in `test/rules.test.ts`.

## engine/: Rust engine (details: [engine/README.md](../engine/README.md))
- `src/board.rs`: board, walls, captures, traps (port of the TS rules).
- `src/search.rs`: MCTS (UCT+RAVE), strength `LEVEL_TABLE` (levels 1 to 7).
- `src/tactics.rs`: forced-capture solver, threats, forks (also used for teaching).
- `src/encircle.rs`: fewest moves to wall round any group (min cut by max flow), root priors; off by default (`tune encircle`).
- `src/nn.rs`: policy/value net inference, no dependencies (format from `nn/train_net.py`).
- `nn/` (Python): `train_net.py` trainer, `label.py` teacher labelling, `thermal_run.py` pauses a job when the machine is hot (README there).
- `src/puct.rs`: tree search guided by a net (`loadnet`, `tune puct_visits`); off by default.
- `src/protocol.rs`: GTP-like text commands (table in the README); `main.rs`: stdin/stdout CLI,
  `bench`, `levelbench`, `randgames`; `lib.rs` (module list); `wasm.rs` + `clock.rs`: WebAssembly entry, JS clock.
- `tests/`: `rules.rs`, `tactics.rs`, `levels.rs`, `nn.rs` (with `fixtures/`), `sizes.rs` (every board size the app offers).
- `wasm/`: **committed** build (`faritany_engine.wasm`, JS loader `faritany-engine.js` + `.d.ts`),
  `build.sh`, `source-hash.sh` / `source.sha256` (hash of the sources it was built from), `smoke-test.mjs`.
- `tools/crosscheck.ts`: replays engine random games through `packages/rules`.
- `match/`: engine-vs-engine runner (`runner.ts`, referee = TS rules), analysis scripts, and
  stored results (`results*/`, large `.jsonl`: do not read, use `stats.py` / `show.ts`). See `match/README.md`.
- `katagodots/`: the app's KataGoDots build (`build.sh`, wasm) and a native build for matches (`build-native.sh`, `kd_main.cpp`, runner engine `kd`).

## apps/web: the app (Vite, plain TypeScript, no framework)
- `index.html`, `src/main.ts` (~1500 lines: screens, side menu and Back, game flow, settings: the big one), `src/view.ts` (board drawing/input, turned board), `src/style.css` (design tokens, light/dark).
- Computer player: `engine-client.ts` (picks level, runs parallel searches, merges) → `engine-worker.ts` (one search in a Worker, loads the wasm) ; `levels.ts` (level budgets, mirror `LEVEL_TABLE`).
- KataGoDots opponent: `kd-client.ts` (thinking times, fetches the net) → `kd-worker.ts` (runs `engine/katagodots` in a Worker).
- Content: `i18n.ts` (en/fr strings, `t()`), `learn.ts` (how-to/lessons text + diagrams), `jump-lesson.ts` and `traps-lesson.ts` (interactive lessons; positions in `traps-data.ts`).
- Board size: `board-size.ts` (the three pages or your own width and height, 5 to 60 points each way; KataGoDots up to 39).
- Game data: `record.ts` (read/write game record text, several games per text), `history.ts` (saved games, localStorage), `capture-jump.ts` (review: jump between captures), `prefs.ts`, `sound.ts`.
- Device: `device.ts` (save and share records, full screen, keep the screen on; Android side `DevicePlugin.java`).
- Two devices: `net/protocol.ts` (host keeps the game, guest shows it), `net/lan.ts` (Android LAN server and sockets), `net/join-link.ts` (join links and QR addresses), `net/qr.ts` (QR code drawing).
- Updates: `update.ts` (web: new build via `version.json`), `release.ts` (Android: checks GitHub Releases for newer APK), `native-update.ts` (Android in-app updater: changed web files only, or the APK).
- `public/`: `sw.js` (service worker), `manifest.webmanifest`, icon.
- `android/`: Capacitor project (`mg.faritany.app`); `signing.sha256` pins the release cert. `capacitor.config.json`.
- Tests: `test/` (vitest) for board-size, capture-jump, history, jump-lesson, traps-lesson, record, view, net, bundle-manifest, release.

## packages/study + docs/lessons
`packages/study/src` (`collect`, `long`, `patterns`, `race`, `traps`): solver-based studies on the engine's
forced captures. `docs/lessons/` holds the lesson text (`race.md`, `glossary.md`) and raw data
(`race-study.jsonl`).

## CI and deployment (`.github/workflows`)
- `ci.yml`: typecheck, tests, build; Rust tests; rules cross-check.
- `pages.yml`: on push to `main`, publishes `apps/web/dist` to GitHub Pages.
- `android.yml`: test APK (debug key) on every PR/push. `android-release.yml`: manual signed release.

## Known gaps
- README says CI checks `wasm/source.sha256`, but no workflow runs `source-hash.sh` yet.
- The root README lists only `packages/rules` and `apps/web`; the engine and study are not mentioned.
