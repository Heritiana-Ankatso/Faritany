# Making the Faritany engine the best

Written 11 December 2026 with the KataGoDots integration. The engine today is a Monte
Carlo tree search with tactical readers (`engine/README.md`). KataGoDots, a neural net
that learned by self-play, is now in the app and gives us a strong, independent
yardstick. The plan, in order:

1. **Measure.** A match tool that plays our engine against KataGoDots (native build of
   `engine/katagodots`, same rules mapping, `kd_search` for its moves) over a few hundred
   games per setting, both colours, cross start, 13 × 13 and 20 × 24, and reports the
   score and an Elo difference. Every change below is accepted only if it wins matches
   (against the previous version and against KataGoDots), as `engine/match` already does
   for levels.
2. **Use the net as a teacher.** Save KataGoDots' policy and value for positions from our
   own games and from random games biased to captures (`faritany-engine randgames`).
   Compare with our engine's choice: positions where they disagree and the net is sure
   are the tactical patterns our readers miss. Turn the most frequent into new readers or
   priors.
3. **Learn our own priors.** Fit a small policy and value model (a few conv layers, tens
   of thousands of parameters, small enough to run in Rust/WASM without a runtime) on
   self-play games of the best engine plus net-labelled positions; use it for MCTS
   priors and for cutting off random games, replacing the hand-set prior table. This is
   where most of the strength is expected.
4. **Self-play loop.** Play the improved engine against itself, keep the wins, retrain;
   repeat while matches improve. Only needs a desktop CPU for the small model.
5. **Search work that does not need a net.** Transposition of equal positions, better
   time use (stop early on forced captures, spend more when the two best moves are
   close), and more parallel searches in the browser.
6. **Opening book.** From step 4's games, for the cross start on each board size.

The rules never change; the app's levels stay (a weaker level is still useful to learn
against), and the strongest level is whatever wins matches.
