# Candidate patterns, awaiting the owner's judgement

Found while studying games and positions (5 December 2026). "Found" and "not found"
are the solver's judgement within its search depth.

1. **Strike back at the lone dot.** In the race along a wall, the runner often escapes
   a net by threatening the defender's single dot behind the break. Of 97 failed
   defending choices against walls of 4 or more, 32 allowed that same reply.
2. **Guard the lone dot first.** With one more defending dot protecting it, a wall of
   3 is enough to catch the break-in (without it, 4 are needed). Walls of 2: not found.
3. **The outer line is a refuge.** A dot on the edge of the board can never be captured,
   because the edge is not a wall (checked: 9,443 captured dots in 4,000 random games,
   none on the outer line).

Looked for and not found: deliberately giving up a dot. In 1,732 recorded engine games
29 cases looked like it; of the 17 largest, none needed the gift for the later capture.
