//! Tree search guided by a policy/value net (`nn.rs`): PUCT, the net's policy as
//! priors and its value instead of random games (as KataGo and AlphaZero do).

use crate::board::{Board, Player};
use crate::nn::Net;

#[derive(Clone, Debug)]
pub struct PuctConfig {
    pub visits: usize,
    pub cpuct: f32,
    /// Children kept per node: the most probable points.
    pub top_k: usize,
    /// First-play urgency: unvisited children start this far below the parent's value.
    pub fpu: f32,
}

impl Default for PuctConfig {
    fn default() -> Self {
        PuctConfig { visits: 200, cpuct: 1.1, top_k: 40, fpu: 0.2 }
    }
}

struct Node {
    mv: u32,
    prior: f32,
    visits: u32,
    /// Sum of values for the player who moved into this node.
    sum: f32,
    mover: Player,
    /// Who moves at this node (after the move; both turn rules).
    turn: Player,
    expanded: bool,
    terminal: bool,
    first: u32,
    n: u32,
}

pub struct PuctResult {
    pub best: Option<usize>,
    /// (point, visits, mover's mean value 0..1)
    pub root: Vec<(usize, u32, f32)>,
    pub value: f32,
}

fn terminal_value(b: &Board) -> f32 {
    let d = b.score[b.turn as usize] - b.score[(3 - b.turn) as usize];
    if d > 0 {
        1.0
    } else if d < 0 {
        -1.0
    } else {
        0.0
    }
}

/// Expand `node` (position `b`): returns the net's value for the player to move.
fn expand(nodes: &mut Vec<Node>, idx: usize, b: &Board, net: &Net, cfg: &PuctConfig, boost: &[(usize, f32)]) -> f32 {
    nodes[idx].expanded = true;
    if b.over {
        nodes[idx].terminal = true;
        return terminal_value(b);
    }
    let (logits, value) = net.eval(b);
    let mut cand: Vec<(usize, f32)> = (0..b.len()).filter(|&i| b.is_free(i)).map(|i| (i, logits[i])).collect();
    if cand.is_empty() {
        nodes[idx].terminal = true;
        return terminal_value(b);
    }
    let m = cand.iter().map(|c| c.1).fold(f32::MIN, f32::max);
    let mut sum = 0.0;
    for c in cand.iter_mut() {
        c.1 = (c.1 - m).exp();
        if let Some(&(_, x)) = boost.iter().find(|&&(p, _)| p == c.0) {
            c.1 *= x;
        }
        sum += c.1;
    }
    cand.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
    cand.truncate(cfg.top_k);
    let s2: f32 = cand.iter().map(|c| c.1).sum::<f32>().max(1e-9);
    let first = nodes.len() as u32;
    let mover = b.turn;
    for (i, p) in &cand {
        nodes.push(Node {
            mv: *i as u32,
            prior: p / s2,
            visits: 0,
            sum: 0.0,
            mover,
            turn: 0,
            expanded: false,
            terminal: false,
            first: 0,
            n: 0,
        });
    }
    nodes[idx].first = first;
    nodes[idx].n = cand.len() as u32;
    let _ = sum;
    value
}

/// PUCT search from `root` for the player to move. `boost` multiplies the net's
/// probability of some root points (from the tactical readers).
pub fn search(root: &Board, net: &Net, cfg: &PuctConfig, boost: &[(usize, f32)]) -> PuctResult {
    let mut nodes: Vec<Node> = Vec::with_capacity(cfg.visits * 8 + 64);
    nodes.push(Node { mv: u32::MAX, prior: 1.0, visits: 0, sum: 0.0, mover: 3 - root.turn, turn: root.turn, expanded: false, terminal: false, first: 0, n: 0 });
    let v0 = expand(&mut nodes, 0, root, net, cfg, boost);
    nodes[0].visits = 1;
    if nodes[0].n == 0 {
        return PuctResult { best: None, root: vec![], value: v0 };
    }
    for _ in 0..cfg.visits {
        let mut b = root.clone();
        let mut path = vec![0usize];
        let mut idx = 0usize;
        let v: f32; // value for the player to move at the leaf
        loop {
            if !nodes[idx].expanded {
                v = expand(&mut nodes, idx, &b, net, cfg, &[]);
                break;
            }
            if nodes[idx].terminal {
                v = terminal_value(&b);
                break;
            }
            let (first, n) = (nodes[idx].first as usize, nodes[idx].n as usize);
            let total: u32 = nodes[first..first + n].iter().map(|c| c.visits).sum();
            let sq = ((total + 1) as f32).sqrt();
            let turn = b.turn;
            // mean value of visited children for the player to move here
            let (mut seen, mut seen_n) = (0.0f32, 0.0f32);
            for c in &nodes[first..first + n] {
                if c.visits > 0 {
                    let q = c.sum / c.visits as f32;
                    seen += if c.mover == turn { q } else { -q } * c.visits as f32;
                    seen_n += c.visits as f32;
                }
            }
            let fpu = if seen_n > 0.0 { seen / seen_n - cfg.fpu } else { -cfg.fpu };
            let mut best = first;
            let mut best_s = f32::MIN;
            for k in first..first + n {
                let c = &nodes[k];
                let q = if c.visits > 0 { c.sum / c.visits as f32 } else { fpu };
                let s = q + cfg.cpuct * c.prior * sq / (1.0 + c.visits as f32);
                if s > best_s {
                    best_s = s;
                    best = k;
                }
            }
            if b.play(nodes[best].mv as usize).is_err() {
                nodes[best].prior = 0.0;
                nodes[best].visits += 1_000_000; // never again
                v = 0.0;
                break;
            }
            nodes[best].turn = b.turn;
            idx = best;
            path.push(idx);
        }
        let leaf_turn = b.turn;
        for &k in &path {
            let nd = &mut nodes[k];
            nd.sum += if nd.mover == leaf_turn { v } else { -v };
            nd.visits += 1;
        }
    }
    let (first, n) = (nodes[0].first as usize, nodes[0].n as usize);
    let mut root_stats: Vec<(usize, u32, f32)> = nodes[first..first + n]
        .iter()
        .filter(|c| c.visits < 1_000_000)
        .map(|c| (c.mv as usize, c.visits, if c.visits > 0 { 0.5 + 0.5 * c.sum / c.visits as f32 } else { 0.0 }))
        .collect();
    root_stats.sort_by(|a, b| b.1.cmp(&a.1));
    PuctResult { best: root_stats.first().map(|t| t.0), root: root_stats, value: v0 }
}
