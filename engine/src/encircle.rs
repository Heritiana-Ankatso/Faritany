//! Large encirclements: how many moves a player needs to close a wall around an
//! enemy group, whatever its size, and where.
//!
//! The tactical solver reads a few moves deep and the random games almost never
//! finish a long wall, so neither sees a slow encirclement of many dots (the way a
//! strong human beats KataGoDots, or KataGoDots beats us on a big board). This
//! counts it exactly, ignoring the defender's replies: a capture happens when the
//! points the defender's dots can reach in the four straight directions without
//! crossing a wall of the attacker no longer touch the edge (`board.rs`). So the
//! fewest free points the attacker must fill to capture a group is a minimum vertex
//! cut between the group and the edge, in the grid of points that are not the
//! attacker's walls: free points cost one move, every other point (enemy dots,
//! captured areas) cannot be taken. A maximum flow finds it.

use crate::board::{other, Board, Player};

const INF: i32 = 1 << 20;

/// An enemy group that `attacker` can enclose by filling `cut` (the fewest free
/// points; one of the smallest such sets).
#[derive(Clone, Debug)]
pub struct Target {
    /// Live enemy dots inside the wall the cut would close (the group and any
    /// other enemy dots in that area).
    pub dots: u32,
    pub cut: Vec<usize>,
}

/// Scratch space for repeated cuts on one board.
pub struct Cutter {
    n: usize,
    // Node-split graph: node 2i is "in" of point i, 2i+1 its "out"; S = 2n, T = 2n+1.
    // Edges in a flat adjacency list with residual capacities.
    head: Vec<i32>,
    to: Vec<u32>,
    cap: Vec<i32>,
    next: Vec<i32>,
    prev: Vec<i32>,
    seen: Vec<u32>,
    stamp: u32,
    queue: Vec<u32>,
}

impl Cutter {
    pub fn new(n: usize) -> Cutter {
        Cutter {
            n,
            head: vec![-1; 2 * n + 2],
            to: Vec::new(),
            cap: Vec::new(),
            next: Vec::new(),
            prev: vec![-1; 2 * n + 2],
            seen: vec![0; 2 * n + 2],
            stamp: 0,
            queue: Vec::new(),
        }
    }

    fn edge(&mut self, a: usize, b: usize, c: i32) {
        let e = self.to.len() as i32;
        self.to.push(b as u32);
        self.cap.push(c);
        self.next.push(self.head[a]);
        self.head[a] = e;
        self.to.push(a as u32);
        self.cap.push(0);
        self.next.push(self.head[b]);
        self.head[b] = e + 1;
    }

    fn bfs(&mut self, s: usize, t: usize) -> bool {
        self.stamp += 1;
        let st = self.stamp;
        self.queue.clear();
        self.queue.push(s as u32);
        self.seen[s] = st;
        let mut qi = 0;
        while qi < self.queue.len() {
            let u = self.queue[qi] as usize;
            qi += 1;
            let mut e = self.head[u];
            while e >= 0 {
                let v = self.to[e as usize] as usize;
                if self.cap[e as usize] > 0 && self.seen[v] != st {
                    self.seen[v] = st;
                    self.prev[v] = e;
                    if v == t {
                        return true;
                    }
                    self.queue.push(v as u32);
                }
                e = self.next[e as usize];
            }
        }
        false
    }

    /// Fewest free points `attacker` must fill so that `group` (live dots of the
    /// defender) is enclosed, if at most `limit`; with the points and the dots
    /// at stake. `extra` points count as defender dots (not free), to test a
    /// defending move.
    pub fn cut(&mut self, b: &Board, attacker: Player, group: &[usize], limit: usize, extra: Option<usize>) -> Option<Target> {
        let n = self.n;
        let w = b.w;
        let (s, t) = (2 * n, 2 * n + 1);
        let on_edge = |i: usize| {
            let (x, y) = (i % w, i / w);
            x == 0 || y == 0 || x + 1 == w || y + 1 == b.h
        };
        if group.iter().any(|&g| on_edge(g)) {
            return None;
        }
        let wall = |i: usize| b.dots[i] == attacker && b.territory[i] == 0 && Some(i) != extra;
        self.head.iter_mut().for_each(|h| *h = -1);
        self.to.clear();
        self.cap.clear();
        self.next.clear();
        for i in 0..n {
            if wall(i) {
                continue;
            }
            let free = b.dots[i] == 0 && b.territory[i] == 0 && Some(i) != extra;
            self.edge(2 * i, 2 * i + 1, if free { 1 } else { INF });
            if on_edge(i) {
                self.edge(2 * i + 1, t, INF);
                continue;
            }
            for j in [i - 1, i + 1, i - w, i + w] {
                if !wall(j) {
                    self.edge(2 * i + 1, 2 * j, INF);
                }
            }
        }
        for &g in group {
            self.edge(s, 2 * g, INF);
        }
        let mut flow = 0;
        while self.bfs(s, t) {
            let mut least = INF;
            let mut v = t;
            while v != s {
                let e = self.prev[v] as usize;
                least = least.min(self.cap[e]);
                v = self.to[e ^ 1] as usize;
            }
            // A path with no free point on it: no wall can close it.
            if least >= INF {
                return None;
            }
            flow += least as usize;
            if flow > limit {
                return None;
            }
            let mut v = t;
            while v != s {
                let e = self.prev[v] as usize;
                self.cap[e] -= least;
                self.cap[e ^ 1] += least;
                v = self.to[e ^ 1] as usize;
            }
        }
        // Of all the smallest walls, the one farthest from the group (it encloses
        // the most): the enclosed side is what cannot reach the edge in the
        // residual graph. Search backwards from T.
        self.stamp += 1;
        let st = self.stamp;
        self.queue.clear();
        self.queue.push(t as u32);
        self.seen[t] = st;
        let mut qi = 0;
        while qi < self.queue.len() {
            let v = self.queue[qi] as usize;
            qi += 1;
            let mut e = self.head[v];
            while e >= 0 {
                let u = self.to[e as usize] as usize;
                if self.cap[(e ^ 1) as usize] > 0 && self.seen[u] != st {
                    self.seen[u] = st;
                    self.queue.push(u as u32);
                }
                e = self.next[e as usize];
            }
        }
        let foe = other(attacker);
        let mut cut = Vec::new();
        let mut dots = 0;
        for i in 0..n {
            if wall(i) {
                continue;
            }
            let inn = self.seen[2 * i] == st;
            let out = self.seen[2 * i + 1] == st;
            if out && !inn {
                cut.push(i);
            }
            if !out && b.dots[i] == foe && b.territory[i] == 0 {
                dots += 1;
            }
        }
        Some(Target { dots, cut })
    }
}

/// Live dots of `p`, in groups linked in the 8 directions.
pub fn groups(b: &Board, p: Player) -> Vec<Vec<usize>> {
    let n = b.len();
    let live = |i: usize| b.dots[i] == p && b.territory[i] == 0;
    let mut seen = vec![false; n];
    let mut out = Vec::new();
    for s in 0..n {
        if seen[s] || !live(s) {
            continue;
        }
        seen[s] = true;
        let mut g = vec![s];
        let mut k = 0;
        while k < g.len() {
            let i = g[k];
            k += 1;
            let (x, y) = ((i % b.w) as i32, (i / b.w) as i32);
            for dy in -1..=1 {
                for dx in -1..=1 {
                    let (xx, yy) = (x + dx, y + dy);
                    if xx < 0 || yy < 0 || xx >= b.w as i32 || yy >= b.h as i32 {
                        continue;
                    }
                    let j = yy as usize * b.w + xx as usize;
                    if !seen[j] && live(j) {
                        seen[j] = true;
                        g.push(j);
                    }
                }
            }
        }
        out.push(g);
    }
    out
}

/// Every enemy group that `attacker` can enclose with at most `limit` moves, with
/// at least `min_dots` dots at stake, best first (dots per move). Groups whose
/// cheapest wall is the same are reported once.
pub fn targets(b: &Board, attacker: Player, limit: usize, min_dots: u32) -> Vec<Target> {
    let mut cutter = Cutter::new(b.len());
    let mut out: Vec<Target> = Vec::new();
    for g in groups(b, other(attacker)) {
        if let Some(t) = cutter.cut(b, attacker, &g, limit, None) {
            if t.dots >= min_dots && !t.cut.is_empty() && !out.iter().any(|o| o.cut == t.cut) {
                out.push(t);
            }
        }
    }
    out.sort_by(|a, c| {
        let ra = a.dots as f32 / a.cut.len() as f32;
        let rc = c.dots as f32 / c.cut.len() as f32;
        rc.partial_cmp(&ra).unwrap()
    });
    out
}

/// Root priors from encirclements, as `(point, prior visits, prior wins)`:
/// - attack: the cut points of enemy groups we can enclose in 2 to `limit` moves
///   (1 is a plain capture, which the tree already favours), the more dots per
///   move the stronger;
/// - defence: for our groups the opponent can enclose so, the points that make
///   their wall longest when we take them (cut points, and the free points next
///   to them), favoured by the dots saved.
/// `weight` scales both, `attack` the attack part again.
pub fn priors(b: &Board, me: Player, limit: usize, min_dots: u32, weight: f32, attack: f32) -> Vec<(usize, f32, f32)> {
    let mut out: Vec<(usize, f32, f32)> = Vec::new();
    let them = other(me);
    // Attack.
    for t in targets(b, me, limit, min_dots).iter().take(4) {
        let k = t.cut.len();
        if k < 2 {
            continue;
        }
        let stake = (t.dots as f32 / k as f32).min(10.0) * weight * attack;
        if stake <= 0.0 {
            continue;
        }
        for &c in &t.cut {
            out.push((c, stake, 0.75 * stake));
        }
    }
    // Defence.
    let mut cutter = Cutter::new(b.len());
    let mut done: Vec<Vec<usize>> = Vec::new();
    for g in groups(b, me) {
        let Some(t) = cutter.cut(b, them, &g, limit, None) else { continue };
        if t.dots < min_dots || t.cut.is_empty() || done.contains(&t.cut) {
            continue;
        }
        done.push(t.cut.clone());
        let k = t.cut.len();
        // Try the cut points and their free neighbours.
        let mut tries: Vec<usize> = Vec::new();
        for &c in &t.cut {
            let (x, y) = ((c % b.w) as i32, (c / b.w) as i32);
            for dy in -1..=1 {
                for dx in -1..=1 {
                    let (xx, yy) = (x + dx, y + dy);
                    if xx < 0 || yy < 0 || xx >= b.w as i32 || yy >= b.h as i32 {
                        continue;
                    }
                    let j = yy as usize * b.w + xx as usize;
                    if b.is_free(j) && !tries.contains(&j) {
                        tries.push(j);
                    }
                }
            }
        }
        if tries.len() > 40 {
            continue;
        }
        let mut grown = g.clone();
        for m in tries {
            grown.push(m);
            let after = cutter.cut(b, them, &grown, limit + 2, Some(m)).map_or(limit + 3, |a| a.cut.len());
            grown.pop();
            let gain = after.saturating_sub(k);
            if gain == 0 {
                continue;
            }
            // Urgent when few moves are left to the opponent.
            let urgency = 1.0 / k as f32;
            let stake = ((t.dots as f32).min(30.0) * urgency * gain as f32).min(20.0) * weight;
            out.push((m, stake, 0.75 * stake));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn board(rows: &[&str]) -> Board {
        let h = rows.len();
        let w = rows[0].len();
        let mut b = Board::new(w, h, false);
        for (y, r) in rows.iter().enumerate() {
            for (x, c) in r.chars().enumerate() {
                let p = match c {
                    'x' => 1,
                    'o' => 2,
                    _ => continue,
                };
                b.put(y * w + x, p).unwrap();
            }
        }
        b
    }

    #[test]
    fn open_ring_needs_its_gaps() {
        let b = board(&[
            ".......",
            "..xxx..",
            ".x.o..."
            , ".x.o.x.",
            "..xxx..",
            ".......",
        ]);
        let t = targets(&b, 1, 6, 1);
        assert_eq!(t.len(), 1);
        assert_eq!(t[0].dots, 2);
        assert_eq!(t[0].cut.len(), 1);
        assert_eq!(t[0].cut[0], 2 * 7 + 5);
    }

    #[test]
    fn group_on_edge_cannot_be_enclosed() {
        let b = board(&["..o..", ".xox.", ".....", "....."]);
        assert!(targets(&b, 1, 8, 1).is_empty());
    }

    #[test]
    fn off_in_every_level() {
        use crate::search::{Config, LEVELS};
        assert_eq!(Config::default().encircle_w, 0.0);
        for n in 1..=LEVELS as u32 {
            assert_eq!(Config::level(n).encircle_w, 0.0, "level {n}");
        }
    }

    #[test]
    fn diagonal_line_inside_walls() {
        // A diagonal line of red dots, blue walls on three sides: one wall to finish.
        let b = board(&[
            "..........",
            ".xxxxxxx..",
            ".x.o......",
            ".x..o.....",
            ".x...o....",
            ".x........",
            ".xxxxxxx..",
            "..........",
        ]);
        let t = targets(&b, 1, 8, 1);
        assert_eq!(t[0].dots, 3);
        assert_eq!(t[0].cut.len(), 4);
    }
}
