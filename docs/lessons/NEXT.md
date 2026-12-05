# Next session

1. A browser app that shows patterns to the owner and asks them questions, with lines
   joining the dots that enclose territory.
   - Is a group away from the edge, but surrounding territory it has captured, safe?
   - The chase drawing: what makes (5,2) a mampisafidy point?
   - Straight and skewed one-step n'aiza n'aiza.
2. Finish and review the computer opponent and new interface (branch `ui`, unreviewed).
   Levels: chosen with a slider, no deliberate blunders; they differ by patterns known,
   depth and time. Only the bottom level misses a roa andro threat; beginners miss
   incoming n'aiza n'aiza and mampisafidy; higher levels know the break-in rule and jump
   ahead as far as they can read.
3. Teach the engine long-range nets and link safety (`packages/study/src/net.ts`,
   `safety.ts`), and measure the effect.
4. Android test app: pull request #6. Release signing key: a script the owner runs.
