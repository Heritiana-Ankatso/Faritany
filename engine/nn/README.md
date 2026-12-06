# A small network that suggests moves

```sh
node engine/nn/selfplay.ts ENGINE DATA --workers 9 --playouts 1500   # until stopped
node engine/nn/replay.ts DATA > positions.jsonl
python3 engine/nn/train.py positions.jsonl model.pt --epochs 14      # PyTorch; CUDA if present
python3 engine/nn/export.py model.pt network.fnn
printf 'loadnet network.fnn\nnewgame 13 13\nplay 6 6\nnetpolicy\n' | engine/target/release/faritany-engine
```

The engine reads the network with no dependencies (`src/net.rs`) and, at the root of
the search only, adds an exploration bonus in proportion to its probabilities
(`set netweight N`, hundredths).

## First network (6 December 2026)

About 1,000 self-play games on 13x13 (1500 random games a move), 156,000 training
positions, 6 blocks of 64 channels. On held-out games: the engine's favourite move
first 31 % of the time, among the first five 57 %. It learnt from the current engine,
so it shares its habits. The value half is trained but not used by the engine.
