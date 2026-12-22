# Learned evaluation: policy/value net

A small fully convolutional net (works on every board size) that predicts the
search's move distribution and who is ahead. Pipeline, ready to run on a GPU machine:

1. **Self-play data** (CPU; the strongest engine we have makes the labels):

   ```sh
   cd engine && cargo build --release
   # 13x13, 20x24 and 32x39; the numbers are games, random games per move, seed, file, threads
   ./target/release/faritany-engine selfplay 13 13 2000 6000 1 data13.txt 8
   ./target/release/faritany-engine selfplay 20 24 600 4000 2 data20.txt 8
   ```

   One line per position: board, player to move, last move, final Blue-minus-Red
   score, dots, captured areas, visit counts of the search. The first 24 moves of a
   game are sampled from the visits, the rest are the best move. Measured here: 13×13
   about 25 s per game per core at 6000 random games.

2. **Training** (PyTorch, `--device cuda`):

   ```sh
   python3 engine/nn/train_net.py --data data13.txt data20.txt --out net.bin \
       --filters 64 --blocks 6 --epochs 30 --batch 256
   ```

   Policy loss = cross entropy to the visit distribution; value = mean squared
   error to `0.5 * result + 0.5 * tanh(margin / 10)`. Prints held-out loss per epoch.
   Batch norm is folded into the convolutions on export; `net.bin` is the whole net
   (`FNN1`, f32 little endian, layout in `train_net.export`).

3. **Check** the Rust inference against PyTorch: `python3 engine/nn/make_fixture.py`
   then `cargo test --release --test nn` (already in the repository: the test fails
   if the file format or the planes drift apart).

4. **Look at a position**: `neteval PATH` in the text protocol prints the value and the
   best free points of a net for the current position.

`src/nn.rs` is dependency-free Rust and runs in the WebAssembly build. Cost of one
evaluation, naive convolutions: filters² × 9 × 2 × blocks multiply-adds per point
(32 filters, 4 blocks, 20×24: about 35 million, a few ms native).

## What is not done

The search does not use the net yet. The intended use is a PUCT tree search (net
policy as the prior, net value instead of random games, or mixed with them) in
`search.rs`, measured against the current engine with `engine/match/runner.ts`.
That should wait for a first trained net: if its held-out policy loss and value error
are poor, more data or a larger net come first.

## Laptops: keep it cool

Run every heavy job through the guard, which pauses it (nothing is lost) at 85 °C and
resumes at 70 °C, reading the CPU and the NVIDIA GPU temperature, at lowest priority:

```sh
python3 engine/nn/thermal_run.py --log temps.csv -- \
    python3 engine/nn/label.py --workers 4 ... --out lab13.txt
python3 engine/nn/thermal_run.py --log temps.csv -- \
    python3 engine/nn/train_net.py --threads 4 --amp --ckpt run.pt ...
```

`label.py` appends each finished game to its output, `train_net.py --ckpt` saves every
epoch and resumes, so a stop at any moment loses at most one game or one epoch.
