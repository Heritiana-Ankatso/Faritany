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

## The owner's answers, 6 December 2026

(`data/owner-answers-20261206.jsonl`.) **1. Strike back at the lone dot: yes.** It forces
Red to defend. Blue then strikes at the upper *n'aiza n'aiza*, which has a weak spot,
forcing Red to defend again; Blue should keep going upward, because Red may attack the
isolated dot used to strike back, and if Red tries, that attack can be broken like the
other group. **2. Guard the lone dot first: yes** (wall of 3). **3. The outer line is a
refuge: yes.** **Chase point (5,2):** the position and the line are right; the dashed
circle I drew is part of the *mampisafidy* threat still to come, not part of the chase.
**Orange dot in the straight one-andro drawing: Blue dot, as read.**
**Group holding captured territory: no, it is not safe.** Red can still capture it, but
the Red dot it captured is gone for good (rule decided, in `docs/rules.md` of pull
request 9).
