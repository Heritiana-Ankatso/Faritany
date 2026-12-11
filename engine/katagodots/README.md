# KataGoDots in Faritany

The web and Android apps can play against **KataGoDots**, a neural-network engine for
Dots by Ivan Kochurkin (KvanTTT) and nikitos4683, a fork of David J. Wu's **KataGo**.
Both are MIT licensed (see `LICENSE-KataGo`); the app credits them in its setup dialog
and settings.

- Code: https://github.com/KvanTTT/KataGoDots (pinned commit in `build.sh`)
- Net: `katadots_b15-s43380960-d6364564.bin.gz` ("the first amateur-level model"),
  from https://github.com/KvanTTT/KataGoDots/releases/tag/model-v1.0.0 (36 MB, sha256
  `29b0b217f5bc16a823bade6691de62f76dd19363d5a718a1d0d449813992b179`). It is not kept
  in this repository: the Pages workflow downloads it into the site as `katagodots/net.dat` (the same gzip bytes; a name without `.gz` so that servers do not unpack it on the way), and the app keeps
  it in the browser cache after the first use.

## How it runs

No server. `kd_harness.cpp` links KataGoDots' Dots rules, input features and CPU net
code (single thread, `kd-sync.patch` makes the evaluator run on the calling thread) with
a small PUCT search, and is compiled to WebAssembly (`build.sh`, needs emsdk).
`apps/web/src/kd-worker.ts` runs it in a worker. Speed is about 4 to 5 net evaluations a
second on a desktop, so the app lets the player choose how long it thinks.

## How Faritany's rules map onto it

Blue is KataGo's black. Empty bases are not captured (`dotsCaptureEmptyBases` off),
which is Faritany's trap rule; "capturer plays again" is handled by the harness, and a
board taller than 32 is transposed (the net was trained on 39 x 32). KataGoDots' "ground"
move does not exist in Faritany and is never played. On 3000 random games of both turn
rules (`faritany-engine randgames`), KataGo's board agrees with Faritany's on every move's
legality; the score differs in about 7 % of the games (a rare capture situation), which
only affects the evaluation the net sees, not the real score.
