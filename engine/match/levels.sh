#!/bin/sh
# Strength levels against each other: each level against the one below it
# (and a few wider gaps), with the native engine (`set level N`; the same
# settings as the web app). Results in engine/match/results-levels/,
# summary with: python3 -I engine/match/stats.py engine/match/results-levels/*.jsonl
#
#   sh engine/match/levels.sh [size] [again 0|1] [games per pair]
set -e
cd "$(dirname "$0")/../.."
size=${1:-13x13}
again=${2:-0}
games=${3:-40}
out=engine/match/results-levels
mkdir -p "$out"
cargo build --release --manifest-path engine/Cargo.toml
for pair in 2:1 3:2 4:3 5:4 6:5 7:6 3:1 5:3 7:5; do
  hi=${pair%:*}
  lo=${pair#*:}
  # Parallel games, so that at most about 6 threads are busy.
  case $hi in 7) conc=1 ;; 6) conc=2 ;; 5) conc=2 ;; *) conc=5 ;; esac
  node engine/match/runner.ts --pair draft:base --size "$size" --again "$again" \
    --ms 60000 --games "$games" --concurrency "$conc" --threads 1 \
    --draft-opts "level=$hi" --base-opts "level=$lo" \
    --out "$out/L$hi-L$lo-$size-again$again.jsonl" --logs "$out" > /dev/null
  echo "L$hi vs L$lo on $size (again $again) done"
done
