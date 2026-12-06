//! Monte Carlo tree search with UCT and RAVE (all-moves-as-first).
//!
//! First draft. Moves considered in the tree are free points near existing
//! dots; random games are played on the points near the dots at the root and
//! scored with the real rules. Moves that capture, moves that block an enemy
//! capture and moves into an enemy trap get prior wins or losses.

use crate::board::{other, Board, Player};
use crate::clock::now_ms;
use crate::net::Net;
use crate::tactics::{solve, straight_runs, threat_moves, Solution, SolveConfig, Status};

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
    /// sides and favours its moves; 4 the root favours moves that make a
    /// capture threat (a capture two own moves away, *roa andro*); 8 the root
    /// reads nets (quiet moves ahead, the jump ahead) around the opponent's
    /// last dot, and around each of its own break-in moves beside a straight
    /// enemy wall, avoiding those that get netted; 16 the root reads
    /// preparations for both sides: forced captures that may begin with a
    /// quiet move (*n'aiza n'aiza* prepared several *andro* ahead).
    pub tactics: u32,
    /// Root solver: attacker moves and node budget per side.
    pub solver_moves: usize,
    pub solver_nodes: u64,
    /// Net reading at the root (tactics bit 8): attacker moves and quiet
    /// radius (how far ahead a net move may be from its target: 1 caps or
    /// jumps one point ahead, 2 jumps two, ...), and node budget.
    pub net_moves: usize,
    pub net_quiet: usize,
    pub net_nodes: u64,
    /// Preparation reading (tactics bit 16): enemy dots tried as targets and
    /// node budget for each.
    pub prepare_targets: usize,
    pub prepare_nodes: u64,
    /// A trained policy network (`loadnet`): at the root, its probabilities
    /// add an exploration bonus weighted by `net_weight`. None: no network.
    pub net: Option<std::sync::Arc<Net>>,
    pub net_weight: f32,
    /// This search is one of `share` parallel searches run elsewhere (the web
    /// app's workers), whose root statistics are merged as threads are: it
    /// plays its part of `playouts`.
    pub share: usize,
    /// Root solver tries the defender's counter-threats (`set counterthreats`;
    /// off in the search, on in the `solve` command).
    pub counter_threats: bool,
    /// Score utility (`set scoreweight`, hundredths): the share of the search
    /// value that comes from the score margin gained since the root instead of
    /// from win/draw/loss alone. Without it a decided game (far ahead or far
    /// behind) gives every move the same value and the search stops caring
    /// about dots. 0: pure win rate. `rootstats` always reports the pure win rate.
    pub score_weight: f32,
    /// Margin scale of that utility in dots (`set scorescale`, tenths; 0: auto).
    pub score_scale: f32,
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
            net_moves: 4,
            net_quiet: 2,
            net_nodes: 20_000,
            prepare_targets: 6,
            prepare_nodes: 800,
            share: 1,
            net: None,
            net_weight: 0.1,
            // Measured: with counter-threat defences the root solver gave no
            // significant gain (+21 Elo, 50 games); without them +147 and +168.
            counter_threats: false,
            score_weight: 0.0,
            score_scale: 0.0,
        }
    }
}

/// Number of strength levels (`Config::level`).
pub const LEVELS: usize = 7;

/// One strength level. No level plays a random or deliberately bad move: a
/// weaker level knows fewer patterns and thinks less, and always plays the
/// best move it finds with what it has.
#[derive(Clone, Copy, Debug)]
pub struct Level {
    /// Experience. Every level knows one-move captures and blocks (tree
    /// priors) and avoids walking into traps.
    /// `threats`: also makes its own capture threats (captures two own moves
    /// away, *roa andro*).
    pub threats: bool,
    /// `reads` N >= 2: also reads forced captures of up to N own moves, the
    /// capture included, for itself and for the opponent, and plays or
    /// prevents them (root solver). With 2 that is the incoming *n'aiza
    /// n'aiza* and *mampisafidy* (one move forms several capture points);
    /// with 3 and 4, such patterns prepared further ahead.
    pub reads: usize,
    /// Node budget of that reading, per side.
    pub read_nodes: u64,
    /// `nets` (moves, reach): reads nets of up to `moves` own moves around the
    /// opponent's last dot, with quiet moves up to `reach` points from it
    /// (counted like a king's steps): a cap, or a jump ahead of at most
    /// `reach` points. The same reading
    /// checks its own break-ins beside a straight wall before playing them.
    pub nets: Option<(usize, usize)>,
    /// Node budget of the net reading around the opponent's last dot; the
    /// break-in checks share as much again.
    pub net_nodes: u64,
    /// Thinking: random games per move, all searches together.
    pub playouts: u64,
    /// Thinking time cap in ms. The number of random games sets the strength,
    /// so a level plays the same on a fast and a slow device; the cap only
    /// bounds the wait on a slow one.
    pub time_ms: u64,
    /// Parallel searches (threads; workers in the web app, merged the same way).
    pub threads: usize,
}

/// Measured in engine/match/levels.md.
pub const LEVEL_TABLE: [Level; LEVELS] = [
    Level { threats: false, reads: 0, read_nodes: 0, nets: None, net_nodes: 0, playouts: 300, time_ms: 1500, threads: 1 },
    Level { threats: true, reads: 0, read_nodes: 0, nets: None, net_nodes: 0, playouts: 300, time_ms: 1500, threads: 1 },
    Level { threats: true, reads: 0, read_nodes: 0, nets: None, net_nodes: 0, playouts: 1000, time_ms: 2500, threads: 1 },
    Level { threats: true, reads: 2, read_nodes: 10_000, nets: None, net_nodes: 0, playouts: 1500, time_ms: 3500, threads: 1 },
    Level { threats: true, reads: 3, read_nodes: 20_000, nets: Some((3, 1)), net_nodes: 2_000, playouts: 3000, time_ms: 5000, threads: 2 },
    Level { threats: true, reads: 3, read_nodes: 30_000, nets: Some((4, 2)), net_nodes: 3_000, playouts: 7000, time_ms: 7000, threads: 3 },
    Level { threats: true, reads: 4, read_nodes: 40_000, nets: Some((5, 3)), net_nodes: 5_000, playouts: 16000, time_ms: 9000, threads: 4 },
];

impl Config {
    /// Settings of strength level `n` (1 to `LEVELS`).
    pub fn level(n: u32) -> Config {
        let l = LEVEL_TABLE[(n.clamp(1, LEVELS as u32) - 1) as usize];
        Config {
            playouts: l.playouts,
            time_ms: l.time_ms,
            tactics: if l.reads >= 2 { 2 } else { 0 }
                | if l.threats { 4 } else { 0 }
                | if l.nets.is_some() { 8 } else { 0 },
            net_moves: l.nets.map_or(4, |n| n.0),
            net_quiet: l.nets.map_or(2, |n| n.1),
            net_nodes: l.net_nodes,
            solver_moves: l.reads.max(1),
            solver_nodes: l.read_nodes,
            threads: l.threads,
            ..Config::default()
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
    /// Pure win/draw/loss results (what `rootstats` reports); `wins` holds the
    /// utility the search follows.
    pwins: f32,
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
            pwins: 0.0,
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
    /// Score margin of each player at the root (index = player), and the scale
    /// of the score utility (`Config::score_weight`).
    root_margin: [i32; 3],
    score_scale: f32,
    /// Extra prior (visits, wins) for root moves, from the tactical solver.
    root_prior: std::collections::HashMap<usize, (f32, f32)>,
    /// The network's probability of every point at the root (empty: none).
    root_policy: std::sync::Arc<Vec<f32>>,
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

    /// Estimated value of child `c` for its player: its results and priors,
    /// blended with its all-moves-as-first results. `shrink` adds that many
    /// half wins, so that one lucky visit does not look certain.
    fn value(&self, c: usize, shrink: f32) -> f32 {
        let ch = &self.nodes[c];
        let n = ch.visits as f32 + ch.prior_n + shrink;
        let q = if n > 0.0 {
            (ch.wins + ch.prior_w + 0.5 * shrink) / n
        } else {
            0.5
        };
        if ch.rave_n > 0.0 {
            let rq = ch.rave_w / ch.rave_n;
            let beta = ch.rave_n / (ch.rave_n + n + ch.rave_n * n / self.cfg.rave_k);
            (1.0 - beta) * q + beta * rq
        } else {
            q
        }
    }

    fn select(&self, idx: usize) -> usize {
        let node = &self.nodes[idx];
        let ln = ((node.visits + 1) as f32).ln();
        let mut best = usize::MAX;
        let mut best_v = f32::NEG_INFINITY;
        let start = node.first_child as usize;
        for c in start..start + node.n_children as usize {
            let ch = &self.nodes[c];
            let v = self.value(c, 0.0);
            let mut u = v + self.cfg.uct_c * (ln / (ch.visits as f32 + 1.0)).sqrt();
            if idx == 0 && !self.root_policy.is_empty() {
                u += self.cfg.net_weight * self.root_policy[ch.mv as usize] * (node.visits as f32).sqrt()
                    / (ch.visits as f32 + 1.0);
            }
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
        let (u1, u2) = if self.cfg.score_weight > 0.0 {
            let sw = self.cfg.score_weight;
            let s = self.score_scale;
            let util = |p: Player, r: f32| -> f32 {
                let d = (b.score[p as usize] - b.score[other(p) as usize]) - self.root_margin[p as usize];
                (1.0 - sw) * r + sw * (0.5 + 0.5 * (d as f32 / s).tanh())
            };
            (util(1, r1), util(2, r2))
        } else {
            (r1, r2)
        };
        for &k in &path {
            let node = &mut self.nodes[k];
            node.visits += 1;
            node.wins += if node.player == 1 { u1 } else { u2 };
            node.pwins += if node.player == 1 { r1 } else { r2 };
            if node.expanded {
                let start = node.first_child as usize;
                let end = start + node.n_children as usize;
                for c in start..end {
                    let ch = &mut self.nodes[c];
                    let m = ch.mv as usize;
                    if self.amaf[m] == ch.player {
                        ch.rave_n += 1.0;
                        ch.rave_w += if ch.player == 1 { u1 } else { u2 };
                    }
                }
            }
        }
        let _ = self.root_player;
    }
}

/// Statistics of one root move in one search.
struct RootMove {
    mv: usize,
    visits: u32,
    wins: f32,
    value: f32,
}

/// Below this many visits for the most visited root move, the search was too
/// short to rank moves by visits (they are then mostly in board order), so the
/// best move is the one with the highest estimated value instead.
pub const MIN_VISITS_TO_RANK: u32 = 16;

pub struct SearchResult {
    pub best: Option<usize>,
    pub playouts: u64,
    /// (move, visits, win rate) for the most visited root moves.
    pub top: Vec<(usize, u32, f32)>,
    /// (move, visits, win rate, estimated value) for every root move, most
    /// visited first.
    pub root: Vec<(usize, u32, f32, f32)>,
}

fn search_thread(
    root: &Board,
    cfg: &Config,
    seed: u64,
    deadline: Option<f64>,
    max_playouts: u64,
    root_prior: &std::collections::HashMap<usize, (f32, f32)>,
    root_policy: &std::sync::Arc<Vec<f32>>,
) -> (Vec<RootMove>, u64) {
    let mut t = Tree {
        nodes: Vec::with_capacity(1 << 16),
        cfg: cfg.clone(),
        rng: Rng::new(seed),
        pool: candidates(root, cfg.playout_radius),
        amaf: vec![0; root.len()],
        root_player: root.turn,
        root_margin: {
            let d = root.score[1] - root.score[2];
            [0, d, -d]
        },
        score_scale: if cfg.score_scale > 0.0 {
            cfg.score_scale
        } else {
            (0.15 * ((root.w * root.h) as f32).sqrt()).max(2.0)
        },
        root_prior: root_prior.clone(),
        root_policy: root_policy.clone(),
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
                if now_ms() >= d {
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
            RootMove {
                mv: ch.mv as usize,
                visits: ch.visits,
                wins: ch.pwins,
                value: t.value(c, 1.0),
            }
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
            root: vec![],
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
            root: vec![],
        };
    }
    let started = now_ms();
    let deadline = if cfg.time_ms > 0 {
        Some(started + cfg.time_ms as f64)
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
        // Weight of what the reading proves: it must not be drowned by the
        // random games of a long search (which misjudge forks).
        let sure = 40.0 + cfg.playouts as f32 / 50.0;
        // The targeted readings (bit 32) stop after 40% of the move's time.
        let stop32 = (cfg.time_ms > 0).then(|| started + 0.4 * cfg.time_ms as f64);
        let late = || stop32.is_some_and(|t| now_ms() > t);
        // What the opponent threatens: favour the points their win depends on,
        // strongly those that stop it (checked by reading again after them).
        let mut theirs = solve(root, other(me), &scfg);
        if theirs.status != Status::Forced && cfg.tactics & 32 != 0 {
            // Threats that need a quiet first move (a net closing in): read them
            // target by target, on our dots near the opponent's last move.
            let near = |a: usize, b: usize| {
                let (ax, ay) = root.xy(a);
                let (bx, by) = root.xy(b);
                ax.abs_diff(bx).max(ay.abs_diff(by))
            };
            for a in root.last.iter().copied().take(1).filter(|&a| a != usize::MAX) {
                let mut targets: Vec<usize> = (0..root.dots.len())
                    .filter(|&i| root.dots[i] == me && root.territory[i] == 0 && near(a, i) <= 4)
                    .collect();
                targets.sort_by_key(|&i| near(a, i));
                for t in targets.into_iter().take(10) {
                    if late() {
                        break;
                    }
                    let c = SolveConfig { target: Some(t), quiet: Some(2), moves: scfg.moves + 1, node_limit: scfg.node_limit.max(40_000), ..scfg.clone() };
                    let s = solve(root, other(me), &c);
                    if s.status == Status::Forced {
                        theirs = s;
                        break;
                    }
                }
            }
        }
        if theirs.status == Status::Forced {
            let mut any_stop = false;
            for &z in &theirs.zone {
                let mut after = root.clone();
                let stops = after.is_legal(z)
                    && after.play(z).is_ok()
                    && (after.over || solve(&after, other(me), &scfg).status != Status::Forced);
                any_stop |= stops;
                if stops {
                    root_prior.insert(z, (sure, 0.95 * sure));
                }
            }
            if any_stop {
                for &z in &theirs.zone {
                    root_prior.entry(z).or_insert((20.0, 17.0));
                }
            }
            // Otherwise nothing stops it: the dots are lost. Let them fall: no
            // reward for defending. Moves there stay free to be judged on
            // their merits (restraining, preparing a counter-attack).
            if !any_stop && cfg.tactics & 64 != 0 {
                // Spend the move where it still counts: attack, or make the
                // dots that are not doomed harder to take (anchor, extend).
                let cands = candidates(root, cfg.radius);
                for m in threat_moves(root, me, &cands) {
                    root_prior.entry(m).or_insert((30.0, 24.0));
                }
                let zone_near = |i: usize| {
                    let (x, y) = root.xy(i);
                    theirs.zone.iter().any(|&z| {
                        let (zx, zy) = root.xy(z);
                        x.abs_diff(zx).max(y.abs_diff(zy)) <= 2
                    })
                };
                for &i in &cands {
                    if root_prior.contains_key(&i) || !root.is_legal(i) || zone_near(i) {
                        continue;
                    }
                    let (x, y) = root.xy(i);
                    let mut own = 0;
                    let mut foe = 0;
                    for dy in -1i32..=1 {
                        for dx in -1i32..=1 {
                            let (nx, ny) = (x as i32 + dx, y as i32 + dy);
                            if (dx != 0 || dy != 0) && nx >= 0 && ny >= 0 && (nx as usize) < root.w && (ny as usize) < root.h {
                                let j = ny as usize * root.w + nx as usize;
                                if root.territory[j] == 0 {
                                    if root.dots[j] == me {
                                        own += 1;
                                    } else if root.dots[j] != 0 {
                                        foe += 1;
                                    }
                                }
                            }
                        }
                    }
                    if own >= 2 && foe >= 1 {
                        root_prior.insert(i, (14.0, 10.0));
                    }
                }
            }
        }
        // A forced capture of our own: favour its first move.
        let mut mine = solve(root, me, &scfg);
        if mine.status != Status::Forced && cfg.tactics & 32 != 0 {
            // Attacks that start with a quiet move: target by target, on enemy
            // dots near the last two moves played.
            let near = |a: usize, b: usize| {
                let (ax, ay) = root.xy(a);
                let (bx, by) = root.xy(b);
                ax.abs_diff(bx).max(ay.abs_diff(by))
            };
            // Enemy dots with our dots pressing around them, the most pressed first.
            let _ = near;
            let mut targets: Vec<(usize, usize)> = Vec::new();
            for i in 0..root.dots.len() {
                if root.dots[i] != other(me) || root.territory[i] != 0 {
                    continue;
                }
                let (x, y) = root.xy(i);
                let mut pressing = 0usize;
                for dy in -2i32..=2 {
                    for dx in -2i32..=2 {
                        let (nx, ny) = (x as i32 + dx, y as i32 + dy);
                        if nx >= 0 && ny >= 0 && (nx as usize) < root.w && (ny as usize) < root.h {
                            let j = ny as usize * root.w + nx as usize;
                            if root.dots[j] == me && root.territory[j] == 0 {
                                pressing += 1;
                            }
                        }
                    }
                }
                if pressing >= 2 {
                    targets.push((usize::MAX - pressing, i));
                }
            }
            targets.sort();
            for (_, t) in targets.into_iter().take(16) {
                if late() {
                    break;
                }
                let c = SolveConfig { target: Some(t), quiet: Some(2), moves: scfg.moves + 1, node_limit: scfg.node_limit.max(40_000), ..scfg.clone() };
                let s = solve(root, me, &c);
                if s.status == Status::Forced {
                    mine = s;
                    break;
                }
            }
        }
        if mine.status == Status::Forced {
            if let Some(m) = mine.line[0].at {
                root_prior.insert(m, (sure, 0.95 * sure));
            }
        }
    }
    if cfg.tactics & 8 != 0 {
        let me = root.turn;
        let them = other(me);
        let sure = 40.0 + cfg.playouts as f32 / 50.0;
        let ncfg = |target: usize| SolveConfig {
            moves: cfg.net_moves,
            quiet: Some(cfg.net_quiet),
            target: Some(target),
            node_limit: cfg.net_nodes,
            // A net can be refuted by a counter-threat: always try them here.
            counter_threats: true,
            ..SolveConfig::default()
        };
        // Can the opponent's last dot be netted, when it is a break-in or a
        // runner beside a straight wall of ours?
        let beside_wall = |i: usize, owner: Player, min: u32| {
            straight_runs(root, i, owner).across.iter().any(|&a| a >= min)
        };
        let last = root.last.iter().copied().find(|&l| {
            l != usize::MAX && root.dots[l] == them && root.territory[l] == 0
        });
        let last = last.filter(|&l| beside_wall(l, me, 2));
        if let Some(l) = last {
            let net = solve(root, me, &ncfg(l));
            if net.status == Status::Forced {
                if let Some(m) = net.line[0].at {
                    let e = root_prior.entry(m).or_insert((0.0, 0.0));
                    *e = (sure, 0.95 * sure);
                }
            }
        }
        // Our own break-ins beside a straight enemy wall of 3 or more: avoid
        // those that the opponent can net. Beside the longest walls first,
        // within a shared node budget, at most 12 of them.
        let mut beside: Vec<(u32, usize)> = cands
            .iter()
            .map(|&m| (*straight_runs(root, m, them).across.iter().max().unwrap(), m))
            .filter(|&(a, _)| a >= 3)
            .collect();
        beside.sort_by(|a, b| b.0.cmp(&a.0));
        // Each reading also costs a look at the whole board: at most 12.
        beside.truncate(12);
        let mut budget = cfg.net_nodes;
        // On a slow device, stop these checks after 40% of the time cap.
        let stop_at = (cfg.time_ms > 0).then(|| started + 0.4 * cfg.time_ms as f64);
        for (_, m) in beside {
            if budget < 500 || stop_at.is_some_and(|t| now_ms() > t) {
                break;
            }
            let mut after = root.clone();
            if after.capture_preview(m, me) > 0 || after.play(m).is_err() || after.territory[m] != 0 {
                continue;
            }
            if after.turn != them {
                continue;
            }
            let mut c = ncfg(m);
            c.node_limit = budget.min(cfg.net_nodes / 2);
            let net = solve(&after, them, &c);
            budget = budget.saturating_sub(net.nodes);
            if net.status == Status::Forced {
                root_prior.insert(m, (sure, 0.0));
            }
        }
    }
    if cfg.tactics & 16 != 0 {
        let me = root.turn;
        let sure = 40.0 + cfg.playouts as f32 / 50.0;
        // Stop after 30% of the time cap: each node is costly on a full board.
        let stop_at = (cfg.time_ms > 0).then(|| started + 0.3 * cfg.time_ms as f64);
        // A forced capture of our own is proven (counter-threats tried): play it.
        // The random games misjudge such moves and would talk the search out of it.
        if let Some((s, _)) = preparation(root, me, cfg, stop_at) {
            if let Some(m) = s.line[0].at {
                return SearchResult {
                    best: Some(m),
                    playouts: 0,
                    top: vec![(m, 0, 1.0)],
                    root: vec![(m, 0, 1.0, 1.0)],
                };
            }
        }
        // A forced capture of the opponent's that starts quietly: favour what stops it.
        if let Some((s, scfg)) = preparation(root, other(me), cfg, stop_at) {
            for &z in &s.zone {
                let mut after = root.clone();
                if after.is_legal(z)
                    && after.play(z).is_ok()
                    && (after.over || solve(&after, other(me), &scfg).status != Status::Forced)
                {
                    let e = root_prior.entry(z).or_insert((0.0, 0.0));
                    *e = (sure, 0.95 * sure);
                }
            }
        }
    }
    if cfg.tactics & 4 != 0 {
        for m in threat_moves(root, root.turn, &cands) {
            root_prior.entry(m).or_insert((12.0, 9.0));
        }
    }
    let root_prior = &root_prior;
    let root_policy = std::sync::Arc::new(cfg.net.as_ref().map_or(Vec::new(), |n| n.policy(root)));
    let root_policy = &root_policy;
    // wasm32-unknown-unknown has no threads (spawning panics): one search there.
    let threads = if cfg!(target_arch = "wasm32") {
        1
    } else {
        cfg.threads.max(1)
    };
    let parts = (threads * cfg.share.max(1)) as u64;
    let per_thread = if cfg.playouts > 0 {
        (cfg.playouts + parts - 1) / parts
    } else {
        0
    };
    let per_thread = if per_thread == 0 && deadline.is_none() {
        10_000
    } else {
        per_thread
    };
    let results: Vec<(Vec<RootMove>, u64)> = if threads == 1 {
        vec![search_thread(
            root, cfg, cfg.seed, deadline, per_thread, root_prior, root_policy,
        )]
    } else {
        parallel(threads, |k| {
            let seed = cfg
                .seed
                .wrapping_add((k as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15));
            search_thread(root, cfg, seed, deadline, per_thread, root_prior, root_policy)
        })
    };
    let mut visits = vec![0u32; root.len()];
    let mut wins = vec![0f32; root.len()];
    // Estimated values, weighted by visits + 1 across searches.
    let mut value = vec![0f32; root.len()];
    let mut weight = vec![0f32; root.len()];
    let mut seen = vec![false; root.len()];
    let mut total = 0;
    for (stats, count) in &results {
        total += count;
        for m in stats {
            seen[m.mv] = true;
            visits[m.mv] += m.visits;
            wins[m.mv] += m.wins;
            let k = m.visits as f32 + 1.0;
            value[m.mv] += m.value * k;
            weight[m.mv] += k;
        }
    }
    let mut all: Vec<(usize, u32, f32, f32)> = (0..root.len())
        .filter(|&m| seen[m])
        .map(|m| {
            let rate = if visits[m] > 0 { wins[m] / visits[m] as f32 } else { 0.0 };
            (m, visits[m], rate, value[m] / weight[m])
        })
        .collect();
    all.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then(b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal))
    });
    let best = match all.first() {
        Some(&(m, v, _, _)) if v >= MIN_VISITS_TO_RANK => Some(m),
        Some(_) => all
            .iter()
            .max_by(|a, b| a.3.partial_cmp(&b.3).unwrap_or(std::cmp::Ordering::Equal))
            .map(|t| t.0),
        None => cands.first().copied(),
    };
    let mut top: Vec<(usize, u32, f32)> = all.iter().filter(|t| t.1 > 0).map(|t| (t.0, t.1, t.2)).collect();
    top.truncate(5);
    let root = all;
    SearchResult {
        best,
        playouts: total,
        top,
        root,
    }
}

/// A forced capture by `attacker` of at most three own moves in which moves
/// before the capture need not threaten anything, as long as they are within two
/// points of the target. Targets: the other side's dots, nearest to the last
/// moves first, skipping those next to a target already tried.
fn preparation(
    root: &Board,
    attacker: Player,
    cfg: &Config,
    stop_at: Option<f64>,
) -> Option<(Solution, SolveConfig)> {
    let apart = |a: usize, b: usize| {
        let ((ax, ay), (bx, by)) = (root.xy(a), root.xy(b));
        ax.abs_diff(bx).max(ay.abs_diff(by))
    };
    let mut dots: Vec<usize> = (0..root.len())
        .filter(|&i| root.dots[i] == other(attacker) && root.territory[i] == 0)
        .collect();
    dots.sort_by_key(|&i| {
        root.last
            .iter()
            .filter(|&&l| l != usize::MAX)
            .map(|&l| apart(i, l))
            .min()
            .unwrap_or(0)
    });
    let mut tried: Vec<usize> = Vec::new();
    for t in dots {
        if tried.len() >= cfg.prepare_targets || stop_at.is_some_and(|t| now_ms() >= t) {
            break;
        }
        if tried.iter().any(|&u| apart(t, u) <= 1) {
            continue;
        }
        tried.push(t);
        let scfg = SolveConfig {
            moves: 3,
            quiet: Some(2),
            target: Some(t),
            node_limit: cfg.prepare_nodes,
            // A quiet move leaves the defender free: always try counter-threats.
            counter_threats: true,
            ..SolveConfig::default()
        };
        let s = solve(root, attacker, &scfg);
        if s.status == Status::Forced {
            return Some((s, scfg));
        }
    }
    None
}

/// Run `job(0..n)` on `n` threads and collect the results in order.
#[cfg(not(target_arch = "wasm32"))]
fn parallel<T: Send, F: Fn(usize) -> T + Sync>(n: usize, job: F) -> Vec<T> {
    let job = &job;
    std::thread::scope(|s| {
        let hs: Vec<_> = (0..n).map(|k| s.spawn(move || job(k))).collect();
        hs.into_iter().map(|h| h.join().unwrap()).collect()
    })
}

/// No threads on wasm32-unknown-unknown: run the jobs one after another
/// (never reached, `search` uses one thread there).
#[cfg(target_arch = "wasm32")]
fn parallel<T, F: Fn(usize) -> T>(n: usize, job: F) -> Vec<T> {
    (0..n).map(job).collect()
}
