# Policy network v1 at the root, 6 December 2026

`ab-net1-13x13`: 13x13, 500 ms, netweight 15 against no network, same build: 98 wins,
19 draws, 83 losses, Elo +26 (95 %: -20 to +73). Not significant: not adopted.
Another program used about six cores throughout, the same for both sides.

`ab-net1-playouts`: the same with 2000 random games a move for both instead of equal
time: 123 wins, 22 draws, 55 losses, Elo +123 (95 %: +77 to +174). The suggestions
help; running the network costs most of the gain.

`ab-small-13x13`: a smaller network (4 blocks of 32 channels, 8 ms against 38 ms a
position) at 500 ms against none: 95 wins, 11 draws, 94 losses, Elo +2 (95 %: -45 to
+49). No gain: the cost of the larger network does not by itself explain its small
gain at equal time. Not yet explained.
