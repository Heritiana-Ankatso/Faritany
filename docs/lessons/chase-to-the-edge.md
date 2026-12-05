# The chase to the edge: the tables turn / La poursuite jusqu'au bord : la situation se retourne

From the project owner: a common pattern that catches even intermediate players.

Columns 0-5, rows 0-5; row 0 is the outer line of the board.
Before the chase, Red: (0,3) (3,3) (1,4) (2,4) (1,2). Blue: (1,3) (2,3) (0,4) (0,5) (1,5).

| Move | Played | Effect |
| --- | --- | --- |
| 1 | Blue (2,2) | Red was threatening to capture there. |
| 2 | Red (2,1) | threatens (3,2) |
| 3 | Blue (3,2) | forced |
| 4 | Red (4,2) | threatens (3,1) |
| 5 | Blue (3,1) | forced |
| 6 | Red (3,0) | threatens (4,1) |
| 7 | Blue (4,1) | forced |
| 8 | Red (5,1) | threatens (4,0) |
| 9 | Blue (4,0) | reaches the outer line; Red has no threat left |

Now the tables turn: Blue has several mampisafidy opportunities and Red can take only
one point on its turn.

## What Blue gains

**Near the edge** the gain is modest but real. In the owner's example Blue secures its
territory (almost every Blue dot is anchored to the edge) and leads by one dot.

**Far from the edge** the chase runs much longer and the advantage can become massive.
The same position started farther from the edge:

| Starting farther from the edge | Forced Red moves | Blue's mampisafidy points at the end | Red dots at stake |
| --- | --- | --- | --- |
| as above | 4 | 4 | 7 |
| 2 rows | 8 | 8 | 11 |
| 4 rows | 12 | 12 | 15 |
| 6 rows | 16 | 16 | 19 |
| 10 rows | 24 | 24 | 27 |

**Lesson:** a chase you cannot finish is a gift to the one you are chasing, and the
longer it runs, the bigger the gift.
**Leçon :** une poursuite que vous ne pouvez pas conclure est un cadeau à celui que vous
poursuivez, et plus elle dure, plus le cadeau est grand.

## Open

The owner marks (1,1), (3,4), (4,3) and (5,2) as mampisafidy opportunities. The program
finds two simultaneous captures at (1,1), (3,4), (4,3) and (0,2); at (5,2) it finds one
immediate threat and no second one yet.
