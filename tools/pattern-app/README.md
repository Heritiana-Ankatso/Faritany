# Pattern app

Three tabs: cards that show patterns found while studying the game and ask about each
one, the jump-ahead lesson to try as a learner, and a board to draw and send positions. Walls round
captured territory are drawn as in the game; lines join linked dots (dashed when
diagonal). Answers are saved in `answers.jsonl` beside this file.

```sh
npx vite -c tools/pattern-app/vite.config.ts    # then open http://127.0.0.1:5198
```
