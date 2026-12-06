# What the first round produced (6 December 2026)

- `selfplay-games-13x13.tar.gz`: about 1,400 self-play games on 13x13 (1500 random games
  a move, preparation reading on), as written by `selfplay.ts`; unpack, then `replay.ts`.
- `network-v1.fnn`, `model-v1.pt`: 64 channels, 6 blocks, trained on the first 1,000 games.
  `network-small.fnn`, `model-small.pt`: 32 channels, 4 blocks, trained on all of them.
  `.fnn` is what `loadnet` reads, `.pt` is for further training.
- `train-*.log`: held-out accuracy per epoch.

Played before the rule change of the same day (captured dots stay captured): the games
follow the older rule, so retrain on new games before relying on the network.
