//! Monte Carlo tree search with UCT and RAVE (all-moves-as-first).
//!
//! First draft. Moves considered in the tree are free points near existing
//! dots; random games are played on the points near the dots at the root and
//! scored with the real rules. Moves that capture, moves that block an enemy
//! capture and moves into an enemy trap get prior wins or losses.

use crate::board::{other, Board, Player};
use crate::tactics::{solve, SolveConfig, Status};
use std::time::{Duration, Instant};

#[derive(Clone, Debug)]
pub struct Config {
    /// Time per move; 0 means only `playouts` limits the search.
    pub time_ms: u64,
    /// Maximum random games per move (all threads together); 0 means no limit.
    pub playouts: u64,
    pub threads: usize,
    /// Tree moves: free points within this distance of a dot.
    pub radius: usize,
    /// Random-game moves: free points within this distance of a dot at the root.
    pub playout_radius: usize,
    pub uct_c: f32,
    pub rave_k: f32,
    pub expand_after: u32,
    pub max_nodes: usize,
    pub seed: u64,
    /// Tactics, as bits: 1 random games answer captures near the last two
    /// moves (take, else block); 2 the root runs the tactical solver for both
    /// sides and favours its moves.
    pub tactics: u32,
    /// Root solver: attacker moves and node budget per side.
    pub solver_moves: usize,
    pub solver_nodes: u64,
    /// Root solver tries the defender's counter-threats (`set counterthreats`;
    /// off in the search, on in the `solve` command).
    pub counter_threats: bool,
}

impl Default for Config {
    fn default() -> Config {
        Config {
            time_ms: 1000,
            playouts: 0,
            threads: 1,
            radius: 2,
            playout_radius: 3,
            uct_c: 0.35,
            rave_k: 500.0,
            expand_after: 4,
            max_nodes: 3_000_000,
            seed: 0x9e37_79b9_7f4a_7c15,
            tactics: 2,
            solver_moves: 3,
            solver_nodes: 20_000,
            // Measured: with counter-threat defences the root solver gave no
            // significant gain (+21 Elo, 50 games); without them +147 and +168.
            counter_threats: false,
        }
    }
}

pub struct Rng(u64);
impl Rng {
    pub fn new(seed: u64) -> Rng {
        // splitmix64 of the seed, never zero
        let mut z = seed.wrapping_add(0x9e37_79b9_7f4a_7c15);
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        Rng((z ^ (z >> 31)) | 1)
    }
    #[inline]
    pub fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    #[inline]
    pub fn below(&mut self, n: usize) -> usize {
        ((self.next() >> 32) * n as u64 >> 32) as usize
    }
}

#[derive(Clone)]
struct Node {
    mv: u32,
    player: Player,
    expanded: bool,
    first_child: u32,
    n_children: u32,
    visits: u32,
    wins: f32,
    rave_n: f32,
    rave_w: f32,
    prior_n: f32,
    prior_w: f32,
}

impl Node {
    fn new(mv: u32, player: Player) -> Node {
        Node {
            mv,
            player,
            expanded: false,
            first_child: 0,
            n_children: 0,
            visits: 0,
            wins: 0.0,
            rave_n: 0.0,
            rave_w: 0.0,
            prior_n: 0.0,
            prior_w: 0.0,
        }
    }
}

/// Free points within `r` of any dot; near the centre on an empty board.
pub fn candidates(b: &Board, r: usize) -> Vec<usize> {
    let n = b.len();
    let mut near = vec![false; n];
    let mut any = false;
    for i in 0..n {
        if b.dots[i] != 0 {
            any = true;
            let (x, y) = b.xy(i);
            for yy in y.saturating_sub(r)..=(y + r).min(b.h - 1) {
                for xx in x.saturating_sub(r)..=(x + r).min(b.w - 1) {
                    near[yy * b.w + xx] = true;
                }
            }
        }
    }
    if !any {
        let (cx, cy) = (b.w / 2, b.h / 2);
        for yy in cy.saturating_sub(1)..=(cy + 1).min(b.h - 1) {
            for xx in cx.saturating_sub(1)..=(cx + 1).min(b.w - 1) {
                near[yy * b.w + xx] = true;
            }
        }
    }
    let mut out: Vec<usize> = (0..n).filter(|&i| near[i] && b.is_free(i)).collect();
    if out.is_empty() {
        out = (0..n).filter(|&i| b.is_free(i)).collect();
    }
    out
}

struct Tree {
    nodes: Vec<Node>,
    cfg: Config,
    rng: Rng,
    pool: Vec<usize>,
    amaf: Vec<u8>,
    root_player: Player,
    /// Extra prior (visits, wins) for root moves, from the tactical solver.
    root_prior: std::collections::HashMap<usize, (f32, f32)>,
}

impl Tree {
    fn expand(&mut self, idx: usize, b: &mut Board) {
        self.nodes[idx].expanded = true;
        if self.nodes.len() >= self.cfg.max_nodes {
            return;
        }
        let me = b.turn;
        let them = other(me);
        let cands = candidates(b, self.cfg.radius);
        let first = self.nodes.len() as u32;
        for &i in &cands {
            let mut node = Node::new(i as u32, me);
            let mine = b.capture_preview(i, me);
            if mine > 0 {
                node.prior_n = 20.0;
                node.prior_w = 20.0;
            } else {
                let theirs = b.capture_preview(i, them);
                if theirs > 0 {
                    node.prior_n = 20.0;
                    node.prior_w = 18.0;
                } else if b.in_enemy_enclosure(i) {
                    node.prior_n = 30.0;
                    node.prior_w = 0.0;
                }
            }
            if idx == 0 {
                if let Some(&(n, w)) = self.root_prior.get(&i) {
                    node.prior_n += n;
                    node.prior_w += w;
                }
            }
            self.nodes.push(node);
        }
        let node = &mut self.nodes[idx];
        node.first_child = first;
        node.n_children = cands.len() as u32;
    }

    fn select(&self, idx: usize) -> usize {
        let node = &self.nodes[idx];
        let ln = ((node.visits + 1) as f32).ln();
        let mut best = usize::MAX;
        let mut best_v = f32::NEG_INFINITY;
        let start = node.first_child as usize;
        for c in start..start + node.n_children as usize {
            let ch = &self.nodes[c];
            let n = ch.visits as f32 + ch.prior_n;
            let q = if n > 0.0 {
                (ch.wins + ch.prior_w) / n
            } else {
                0.5
            };
            let v = if ch.rave_n > 0.0 {
                let rq = ch.rave_w / ch.rave_n;
                let beta = ch.rave_n / (ch.rave_n + n + ch.rave_n * n / self.cfg.rave_k);
                (1.0 - beta) * q + beta * rq
            } else {
                q
            };
            let u = v + self.cfg.uct_c * (ln / (ch.visits as f32 + 1.0)).sqrt();
            if u > best_v {
                best_v = u;
                best = c;
            }
        }
        best
    }

    /// A capture for the player to move near the last two moves, else a point
    /// where the opponent would capture there (to block it).
    fn urgent(&mut self, b: &mut Board) -> Option<usize> {
        let me = b.turn;
        let them = other(me);
        let (w, h) = (b.w, b.h);
        let mut take = (0, usize::MAX);
        let mut block = (0, usize::MAX);
        for &l in &b.last.clone() {
            if l == usize::MAX {
                continue;
            }
            let (x, y) = (l % w, l / w);
            for yy in y.saturating_sub(1)..=(y + 1).min(h - 1) {
                for xx in x.saturating_sub(1)..=(x + 1).min(w - 1) {
                    let i = yy * w + xx;
                    if !b.is_free(i) {
                        continue;
                    }
                    if b.closing_starts(me, i).1 > 0 {
                        let g = b.capture_preview_within(i, me, 12);
                        if g > take.0 {
                            take = (g, i);
                        }
                    }
                    if take.0 == 0 && b.closing_starts(them, i).1 > 0 {
                        let g = b.capture_preview_within(i, them, 12);
                        if g > block.0 {
                            block = (g, i);
                        }
                    }
                }
            }
        }
        if take.0 > 0 {
            Some(take.1)
        } else if block.0 > 0 {
            Some(block.1)
        } else {
            None
        }
    }

    fn playout(&mut self, b: &mut Board) {
        let n = self.pool.len();
        let tactical = self.cfg.tactics & 1 != 0;
        let mut k = 0;
        // Fisher-Yates while playing.
        while k < n {
            if b.over {
                break;
            }
            if tactical {
                if let Some(u) = self.urgent(b) {
                    let p = b.turn;
                    if b.play(u).is_ok() && self.amaf[u] == 0 {
                        self.amaf[u] = p;
                    }
                    continue;
                }
            }
            let j = k + self.rng.below(n - k);
            self.pool.swap(k, j);
            let i = self.pool[k];
            k += 1;
            if !b.is_legal(i) {
                continue;
            }
            // Mostly avoid walking into an enemy trap.
            if b.in_enemy_enclosure(i) && self.rng.below(8) != 0 {
                continue;
            }
            let p = b.turn;
            if b.play(i).is_ok() && self.amaf[i] == 0 {
                self.amaf[i] = p;
            }
        }
    }

    fn iterate(&mut self, root: &Board) {
        let mut b = root.clone();
        self.amaf.iter_mut().for_each(|a| *a = 0);
        let mut path: Vec<usize> = Vec::with_capacity(32);
        let mut idx = 0usize;
        path.push(0);
        loop {
            if b.over {
                break;
            }
            if !self.nodes[idx].expanded {
                if idx == 0 || self.nodes[idx].visits >= self.cfg.expand_after {
                    self.expand(idx, &mut b);
                } else {
                    break;
                }
            }
            if self.nodes[idx].n_children == 0 {
                break;
            }
            let c = self.select(idx);
            let mv = self.nodes[c].mv as usize;
            let p = b.turn;
            if b.play(mv).is_err() {
                break; // cannot happen: children are legal moves of this position
            }
            if self.amaf[mv] == 0 {
                self.amaf[mv] = p;
            }
            path.push(c);
            idx = c;
        }
        self.playout(&mut b);
        let result = |p: Player| -> f32 {
            let d = b.score[p as usize] - b.score[other(p) as usize];
            if d > 0 {
                1.0
            } else if d == 0 {
                0.5
            } else {
                0.0
            }
        };
        let r1 = result(1);
        let r2 = result(2);
        for &k in &path {
            let node = &mut self.nodes[k];
            node.visits += 1;
            node.wins += if node.player == 1 { r1 } else { r2 };
            if node.expanded {
                let start = node.first_child as usize;
                let end = start + node.n_children as usize;
                for c in start..end {
                    let ch = &mut self.nodes[c];
                    let m = ch.mv as usize;
                    if self.amaf[m] == ch.player {
                        ch.rave_n += 1.0;
                        ch.rave_w += if ch.player == 1 { r1 } else { r2 };
                    }
                }
            }
        }
        let _ = self.root_player;
    }
}

pub struct SearchResult {
    pub best: Option<usize>,
    pub playouts: u64,
    /// (move, visits, win rate) for the most visited root moves.
    pub top: Vec<(usize, u32, f32)>,
}

fn search_thread(
    root: &Board,
    cfg: &Config,
    seed: u64,
    deadline: Option<Instant>,
    max_playouts: u64,
    root_prior: &std::collections::HashMap<usize, (f32, f32)>,
) -> (Vec<(usize, u32, f32)>, u64) {
    let mut t = Tree {
        nodes: Vec::with_capacity(1 << 16),
        cfg: cfg.clone(),
        rng: Rng::new(seed),
        pool: candidates(root, cfg.playout_radius),
        amaf: vec![0; root.len()],
        root_player: root.turn,
        root_prior: root_prior.clone(),
    };
    t.nodes.push(Node::new(u32::MAX, other(root.turn)));
    let mut count = 0u64;
    loop {
        t.iterate(root);
        count += 1;
        if max_playouts > 0 && count >= max_playouts {
            break;
        }
        if count % 16 == 0 {
            if let Some(d) = deadline {
                if Instant::now() >= d {
                    break;
                }
            }
        }
    }
    let r = &t.nodes[0];
    let start = r.first_child as usize;
    let stats = (start..start + r.n_children as usize)
        .map(|c| {
            let ch = &t.nodes[c];
            (
                ch.mv as usize,
                ch.visits,
                if ch.visits > 0 {
                    ch.wins / ch.visits as f32
                } else {
                    0.0
                },
            )
        })
        .collect();
    (stats, count)
}

pub fn search(root: &Board, cfg: &Config) -> SearchResult {
    if root.over {
        return SearchResult {
            best: None,
            playouts: 0,
            top: vec![],
        };
    }
    let cands = candidates(root, cfg.radius);
    // An immediate capture that also leaves nothing to fear is not detected
    // here; the tree priors handle captures. Single legal move: play it.
    if cands.len() == 1 {
        return SearchResult {
            best: Some(cands[0]),
            playouts: 0,
            top: vec![],
        };
    }
    let start = Instant::now();
    let deadline = if cfg.time_ms > 0 {
        Some(start + Duration::from_millis(cfg.time_ms))
    } else {
        None
    };
    let mut root_prior = std::collections::HashMap::new();
    if cfg.tactics & 2 != 0 {
        let me = root.turn;
        let scfg = SolveConfig {
            moves: cfg.solver_moves,
            node_limit: cfg.solver_nodes,
            counter_threats: cfg.counter_threats,
            ..SolveConfig::default()
        };
        // What the opponent threatens: favour the points their win depends on.
        let theirs = solve(root, other(me), &scfg);
        if theirs.status == Status::Forced {
            for &z in &theirs.zone {
                root_prior.insert(z, (20.0, 17.0));
            }
        }
        // A forced capture of our own: favour its first move.
        let mine = solve(root, me, &scfg);
        if mine.status == Status::Forced {
            if let Some(m) = mine.line[0].at {
                root_prior.insert(m, (40.0, 38.0));
            }
        }
    }
    let root_prior = &root_prior;
    let threads = cfg.threads.max(1);
    let per_thread = if cfg.playouts > 0 {
        (cfg.playouts + threads as u64 - 1) / threads as u64
    } else {
        0
    };
    let per_thread = if per_thread == 0 && deadline.is_none() {
        10_000
    } else {
        per_thread
    };
    let results: Vec<(Vec<(usize, u32, f32)>, u64)> = if threads == 1 {
        vec![search_thread(
            root, cfg, cfg.seed, deadline, per_thread, root_prior,
        )]
    } else {
        std::thread::scope(|s| {
            let hs: Vec<_> = (0..threads)
                .map(|k| {
                    let seed = cfg
                        .seed
                        .wrapping_add((k as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15));
                    s.spawn(move || {
                        search_thread(root, cfg, seed, deadline, per_thread, root_prior)
                    })
                })
                .collect();
            hs.into_iter().map(|h| h.join().unwrap()).collect()
        })
    };
    let mut visits = vec![0u32; root.len()];
    let mut wins = vec![0f32; root.len()];
    let mut total = 0;
    for (stats, count) in &results {
        total += count;
        for &(m, v, w) in stats {
            visits[m] += v;
            wins[m] += w * v as f32;
        }
    }
    let mut top: Vec<(usize, u32, f32)> = (0..root.len())
        .filter(|&m| visits[m] > 0)
        .map(|m| (m, visits[m], wins[m] / visits[m] as f32))
        .collect();
    top.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then(b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal))
    });
    let best = top.first().map(|t| t.0).or_else(|| cands.first().copied());
    top.truncate(5);
    SearchResult {
        best,
        playouts: total,
        top,
    }
}
