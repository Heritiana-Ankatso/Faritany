# Practice app

A small local app for showing and trying positions: the break-in beside a wall and the
chase to the edge. It listens on this computer only and saves every game in `games/`.

```sh
cargo build --release --manifest-path engine/Cargo.toml
node tools/practice-app/server.ts   # then open http://127.0.0.1:5199 (add ?chase for the chase)
```

The owner's games played in it are in `docs/lessons/games/`.
