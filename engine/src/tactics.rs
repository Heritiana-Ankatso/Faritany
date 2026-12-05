//! Tactical reading, separate from the search so that it can be used on its own
//! (protocol commands `threats`, `solve`, `features`, and teaching material).
//!
//! - Capture points: where a player would capture with one dot.
//! - Forced captures: a sequence of at most N moves of the attacker that wins at
//!   least `min_gain` dots net (captures minus dots lost to counter-captures),
//!   whatever the defender answers. Every attacker move before the last one
//!   must threaten a capture (threat-space search), so a forced capture that
//!   starts with a quiet move is not found.
//!
//! Defender answers tried at each step: every free point of the relevance zone
//! (the points the attacker's win after a pass depends on), every capturing move
//! anywhere, every move that closes a loop near the zone, and every move near
//! the fight that creates a new capture threat of the defender's own (a
//! counter-threat). Any other move is treated as a pass. This is exact for a
//! one-move threat: only occupying the capture point or capturing can stop it.
//! For longer sequences a gap is left: a quiet defender move outside the zone
//! that prepares a counter-capture two or more moves later is not tried. The
//! option `wide` adds every point near the target as a defence, to check.

use crate::board::{other, Board, Player};
use std::collections::HashSet;

/// A point where `player` would capture now.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CapturePoint {
    pub at: usize,
    /// Enemy dots in the areas the dot closes (nested dots not counted).
    pub dots: u32,
}

/// Every point where `p` would capture with one dot, most dots first.
pub fn capture_points(b: &mut Board, p: Player) -> Vec<CapturePoint> {
    let mut out = Vec::new();
    for i in 0..b.len() {
        if b.is_free(i) && b.closing_starts(p, i).1 > 0 {
            let dots = b.capture_preview(i, p);
            if dots > 0 {
                out.push(CapturePoint { at: i, dots });
            }
        }
    }
    out.sort_by(|a, c| c.dots.cmp(&a.dots).then(a.at.cmp(&c.at)));
    out
}

/// Moves of `p` among `moves` that capture nothing now but leave `p` a capture
/// point that was not there before: a capture two of `p`'s own moves away
/// (*roa andro*). Plain threats; whether the opponent can answer is not read.
pub fn threat_moves(b: &Board, p: Player, moves: &[usize]) -> Vec<usize> {
    let mut base = b.clone();
    base.turn = p;
    let before: HashSet<usize> = capture_points(&mut base, p).iter().map(|c| c.at).collect();
    let mut out = Vec::new();
    for &m in moves {
        if !base.is_legal(m) || base.capture_preview(m, p) > 0 {
            continue;
        }
        let mut after = base.clone();
        if after.play(m).is_err() || after.territory[m] != 0 {
            continue; // the dot fell into a trap
        }
        if capture_points(&mut after, p).iter().any(|c| !before.contains(&c.at)) {
            out.push(m);
        }
    }
    out
}

/// Score of `p` minus score of the other player.
pub fn net(b: &Board, p: Player) -> i32 {
    b.score[p as usize] - b.score[other(p) as usize]
}

/// The board with the other player to move (a pass; Faritany has none, the
/// solver uses it to ask "what if the defender ignored this?").
pub fn passed(b: &Board) -> Board {
    let mut c = b.clone();
    c.turn = other(c.turn);
    c
}

/// Straight runs of `enemy` dots beside point `i`, for the owner's heuristic
/// on breaking into enemy territory. For each straight neighbour of `i`
/// (north, east, south, west) that holds a live `enemy` dot: `along` is the
/// number of enemy dots in a row starting there and going away from `i`;
/// `across` is the length of the straight row through that dot at right angles
/// to the step from `i`. Zero where the neighbour is not a live enemy dot.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StraightRuns {
    pub along: [u32; 4],
    pub across: [u32; 4],
    /// Size of the straight-connected (4-direction) enemy groups touching `i`.
    pub group: u32,
}

pub fn straight_runs(b: &Board, i: usize, enemy: Player) -> StraightRuns {
    let (w, h) = (b.w as i32, b.h as i32);
    let (x, y) = ((i % b.w) as i32, (i / b.w) as i32);
    let live = |x: i32, y: i32| {
        x >= 0 && y >= 0 && x < w && y < h && {
            let j = (y * w + x) as usize;
            b.dots[j] == enemy && b.territory[j] == 0
        }
    };
    let dirs = [(0, -1), (1, 0), (0, 1), (-1, 0)];
    let mut r = StraightRuns::default();
    for (k, &(dx, dy)) in dirs.iter().enumerate() {
        let (nx, ny) = (x + dx, y + dy);
        if !live(nx, ny) {
            continue;
        }
        let mut n = 0;
        let (mut cx, mut cy) = (nx, ny);
        while live(cx, cy) {
            n += 1;
            cx += dx;
            cy += dy;
        }
        r.along[k] = n;
        let (px, py) = (dy, dx); // at right angles
        let mut m = 1;
        for s in [1, -1] {
            let (mut cx, mut cy) = (nx + s * px, ny + s * py);
            while live(cx, cy) {
                m += 1;
                cx += s * px;
                cy += s * py;
            }
        }
        r.across[k] = m;
    }
    // 4-connected enemy groups touching i.
    let mut seen = HashSet::new();
    let mut stack: Vec<(i32, i32)> = dirs
        .iter()
        .map(|&(dx, dy)| (x + dx, y + dy))
        .filter(|&(a, c)| live(a, c))
        .collect();
    for &(a, c) in &stack {
        seen.insert((a, c));
    }
    while let Some((a, c)) = stack.pop() {
        for &(dx, dy) in &dirs {
            let q = (a + dx, c + dy);
            if live(q.0, q.1) && seen.insert(q) {
                stack.push(q);
            }
        }
    }
    r.group = seen.len() as u32;
    r
}

#[derive(Clone, Debug)]
pub struct SolveConfig {
    /// Attacker moves allowed, the capturing move included.
    pub moves: usize,
    /// Net dots the attacker must win.
    pub min_gain: i32,
    /// If set, this enemy dot must be among the captured ones.
    pub target: Option<usize>,
    /// Attacker moves are tried only within this distance of an enemy dot.
    pub contact: usize,
    pub node_limit: u64,
    /// Also try quiet attacker moves (no immediate threat, such as a net
    /// ahead of a running group) on free points within this distance of the
    /// target. Much slower; needs `target`.
    pub quiet: Option<usize>,
    /// The defender moves first (the attacker's win must survive any answer).
    pub defender_first: bool,
    /// Also try every free point within this distance of the target as a
    /// defence (a wider, slower check of the relevance zone).
    pub wide: Option<usize>,
    /// Try defender moves that create a counter-threat (on by default; the
    /// search turns it off, see `search.rs`).
    pub counter_threats: bool,
}

impl Default for SolveConfig {
    fn default() -> Self {
        SolveConfig {
            moves: 3,
            min_gain: 1,
            target: None,
            contact: 2,
            node_limit: 200_000,
            quiet: None,
            defender_first: false,
            wide: None,
            counter_threats: true,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// Forced against every defence tried (see the module comment).
    Forced,
    /// No forcing sequence among the candidate moves searched.
    NotFound,
    /// Stopped at the node limit before an answer.
    NodeLimit,
}

#[derive(Clone, Debug)]
pub struct Step {
    pub player: Player,
    /// None: the defender has no relevant answer (any move is like a pass).
    pub at: Option<usize>,
    /// Attacker steps: capture points that would win after this move.
    pub threats: usize,
    /// Defender steps: answers tried here (all of them fail).
    pub answers: usize,
}

#[derive(Clone, Debug)]
pub struct Solution {
    pub status: Status,
    pub attacker: Player,
    /// Principal line: the attacker's moves and the defender's most stubborn answers.
    pub line: Vec<Step>,
    /// Net dots won at the end of the principal line.
    pub gain: i32,
    /// Points the win depends on (defender moves elsewhere are treated as passes).
    pub zone: Vec<usize>,
    pub nodes: u64,
}

impl Solution {
    /// "capture" (one move), "fork" (a move making two or more winning capture
    /// points: the defender must choose), or "chase" (single threats in a row).
    pub fn kind(&self) -> &'static str {
        if self.status != Status::Forced {
            return "none";
        }
        let attacker_steps: Vec<&Step> = self
            .line
            .iter()
            .filter(|s| s.player == self.attacker && s.at.is_some())
            .collect();
        if attacker_steps.len() <= 1 {
            "capture"
        } else if attacker_steps.iter().any(|s| s.threats >= 2) {
            "fork"
        } else {
            "chase"
        }
    }
}

struct Proof {
    line: Vec<Step>,
    zone: HashSet<usize>,
    gain: i32,
}

struct Solver<'a> {
    cfg: &'a SolveConfig,
    attacker: Player,
    root_net: i32,
    nodes: u64,
    aborted: bool,
}

impl<'a> Solver<'a> {
    fn success(&self, b: &Board) -> bool {
        net(b, self.attacker) - self.root_net >= self.cfg.min_gain
            && self
                .cfg
                .target
                .map_or(true, |t| b.territory[t] == self.attacker)
    }

    fn tick(&mut self) -> bool {
        self.nodes += 1;
        if self.nodes > self.cfg.node_limit {
            self.aborted = true;
        }
        !self.aborted
    }

    /// Capture points of the attacker (to move on `b`) that win at once.
    fn winning_captures(&self, b: &mut Board) -> Vec<(usize, Board)> {
        let mut out = Vec::new();
        for c in capture_points(b, self.attacker) {
            let mut b1 = b.clone();
            if b1.play(c.at).is_ok() && self.success(&b1) {
                out.push((c.at, b1));
            }
        }
        out
    }

    /// Attacker moves worth trying: free points next to an attacker dot and
    /// within `contact` of a live enemy dot, plus capture points.
    fn attacker_moves(&self, b: &mut Board) -> Vec<usize> {
        self.contact_moves(b, self.attacker)
    }

    /// Free points next to a dot of `a` and within `contact` of a live dot of
    /// the other colour.
    fn contact_moves(&self, b: &mut Board, a: Player) -> Vec<usize> {
        let d = other(a);
        let (w, h) = (b.w, b.h);
        let r = self.cfg.contact;
        let mut out = Vec::new();
        for i in 0..b.len() {
            if !b.is_free(i) {
                continue;
            }
            let (x, y) = (i % w, i / w);
            let mut near_own = false;
            let mut near_enemy = false;
            for yy in y.saturating_sub(r)..=(y + r).min(h - 1) {
                for xx in x.saturating_sub(r)..=(x + r).min(w - 1) {
                    let j = yy * w + xx;
                    if b.territory[j] != 0 {
                        continue;
                    }
                    if b.dots[j] == d {
                        near_enemy = true;
                    }
                    if b.dots[j] == a && xx.abs_diff(x) <= 1 && yy.abs_diff(y) <= 1 {
                        near_own = true;
                    }
                }
            }
            if near_own && near_enemy {
                out.push(i);
            }
        }
        out
    }

    /// OR node: the attacker is to move on `b` with `d` moves left.
    fn attack(&mut self, b: &mut Board, d: usize) -> Option<Proof> {
        if d == 0 || b.over || !self.tick() {
            return None;
        }
        if let Some((c, b1)) = self.winning_captures(b).into_iter().next() {
            let mut zone = HashSet::new();
            zone.insert(c);
            return Some(Proof {
                line: vec![Step {
                    player: self.attacker,
                    at: Some(c),
                    threats: 0,
                    answers: 0,
                }],
                zone,
                gain: net(&b1, self.attacker) - self.root_net,
            });
        }
        if d == 1 {
            return None;
        }
        let a = self.attacker;
        let mut moves = self.attacker_moves(b);
        let mut quiet_ok = HashSet::new();
        if let (Some(r), Some(t)) = (self.cfg.quiet, self.cfg.target) {
            let (tx, ty) = (t % b.w, t / b.w);
            for y in ty.saturating_sub(r)..=(ty + r).min(b.h - 1) {
                for x in tx.saturating_sub(r)..=(tx + r).min(b.w - 1) {
                    let i = y * b.w + x;
                    if b.is_free(i) {
                        quiet_ok.insert(i);
                        if !moves.contains(&i) {
                            moves.push(i);
                        }
                    }
                }
            }
        }
        for m in moves {
            if self.aborted {
                return None;
            }
            let mut b1 = b.clone();
            let Ok(info) = b1.play(m) else { continue };
            if info.trapped || b1.over {
                continue;
            }
            let (proof, threats) = if b1.turn == a {
                // Captured something small and plays again.
                (self.attack(&mut b1, d - 1), 0)
            } else {
                let mut bp = passed(&b1);
                let threats = self.winning_captures(&mut bp).len();
                if threats == 0 && !quiet_ok.contains(&m) {
                    continue; // not forcing
                }
                (self.defend(&mut b1, d - 1), threats)
            };
            if let Some(mut p) = proof {
                p.zone.insert(m);
                p.line.insert(
                    0,
                    Step {
                        player: a,
                        at: Some(m),
                        threats,
                        answers: 0,
                    },
                );
                return Some(p);
            }
        }
        None
    }

    /// AND node: the defender is to move on `b`; the attacker has `d` moves left.
    fn defend(&mut self, b: &mut Board, d: usize) -> Option<Proof> {
        if b.over || !self.tick() {
            return None;
        }
        let dp = other(self.attacker);
        let mut bp = passed(b);
        let r0 = self.attack(&mut bp, d)?;
        let mut zone = r0.zone.clone();
        // Answers: zone points, captures anywhere, loop-closing moves near the zone.
        let mut cands: Vec<usize> = zone.iter().copied().filter(|&i| b.is_free(i)).collect();
        for c in capture_points(b, dp) {
            cands.push(c.at);
        }
        let (w, h) = (b.w, b.h);
        let (mut x0, mut x1, mut y0, mut y1) = (w, 0, h, 0);
        for &z in &zone {
            x0 = x0.min(z % w);
            x1 = x1.max(z % w);
            y0 = y0.min(z / w);
            y1 = y1.max(z / w);
        }
        if x0 <= x1 {
            for y in y0.saturating_sub(2)..=(y1 + 2).min(h - 1) {
                for x in x0.saturating_sub(2)..=(x1 + 2).min(w - 1) {
                    let i = y * w + x;
                    if b.is_free(i) && b.closing_starts(dp, i).1 > 0 {
                        cands.push(i);
                    }
                }
            }
        }
        // Counter-threats: defender moves near the fight that create a new
        // capture point for the defender (the attacker may have to answer).
        let before: HashSet<usize> = capture_points(b, dp).iter().map(|c| c.at).collect();
        let counter = if self.cfg.counter_threats {
            self.contact_moves(b, dp)
        } else {
            vec![]
        };
        for i in counter {
            let mut b1 = b.clone();
            if b1.play(i).is_err() || b1.over {
                continue;
            }
            let mut bp = b1.clone();
            bp.turn = dp;
            if capture_points(&mut bp, dp)
                .iter()
                .any(|c| !before.contains(&c.at))
            {
                cands.push(i);
            }
        }
        if let (Some(r), Some(t)) = (self.cfg.wide, self.cfg.target) {
            let (tx, ty) = (t % w, t / w);
            for y in ty.saturating_sub(r)..=(ty + r).min(h - 1) {
                for x in tx.saturating_sub(r)..=(tx + r).min(w - 1) {
                    if b.is_free(y * w + x) {
                        cands.push(y * w + x);
                    }
                }
            }
        }
        // Zone points first (in order), then the rest; no repeats.
        let mut zone_first: Vec<usize> = zone.iter().copied().filter(|&i| b.is_free(i)).collect();
        zone_first.sort_unstable();
        let mut seen = HashSet::new();
        cands = zone_first
            .into_iter()
            .chain(cands)
            .filter(|&i| seen.insert(i))
            .collect();
        let tried = cands.len();
        let mut best: Option<(usize, Proof)> = None;
        for m in cands {
            if self.aborted {
                return None;
            }
            let mut b1 = b.clone();
            if b1.play(m).is_err() {
                continue;
            }
            let r = if self.success(&b1) {
                // The answer itself hands the attacker the dots (a trap).
                Some(Proof {
                    line: vec![],
                    zone: HashSet::new(),
                    gain: net(&b1, self.attacker) - self.root_net,
                })
            } else if b1.over {
                None
            } else if b1.turn == dp {
                self.defend(&mut b1, d)
            } else {
                self.attack(&mut b1, d)
            };
            let r = r?; // this answer refutes the attack
            zone.extend(r.zone.iter().copied());
            // Principal line: the answer that gives the attacker least, then the longest.
            if best.as_ref().map_or(true, |(_, p)| {
                r.gain < p.gain || (r.gain == p.gain && r.line.len() > p.line.len())
            }) {
                best = Some((m, r));
            }
        }
        let (at, mut p) = match best {
            Some((m, p)) => (Some(m), p),
            None => (None, r0),
        };
        p.line.insert(
            0,
            Step {
                player: dp,
                at,
                threats: 0,
                answers: tried,
            },
        );
        p.zone = zone;
        Some(p)
    }
}

/// Look for a forced capture by `attacker`. The attacker moves first, even if
/// it is not its turn (as if the defender passed: "what does the attacker
/// threaten?"), unless `defender_first`. Shortest sequences are tried first.
pub fn solve(b: &Board, attacker: Player, cfg: &SolveConfig) -> Solution {
    let mut root = b.clone();
    root.turn = attacker;
    let mut s = Solver {
        cfg,
        attacker,
        root_net: net(b, attacker),
        nodes: 0,
        aborted: false,
    };
    if cfg.defender_first {
        root.turn = other(attacker);
    }
    for d in 1..=cfg.moves.max(1) {
        let found = if cfg.defender_first {
            s.defend(&mut root, d)
        } else {
            s.attack(&mut root, d)
        };
        if let Some(p) = found {
            let mut zone: Vec<usize> = p.zone.into_iter().collect();
            zone.sort_unstable();
            return Solution {
                status: Status::Forced,
                attacker,
                line: p.line,
                gain: p.gain,
                zone,
                nodes: s.nodes,
            };
        }
        if s.aborted {
            break;
        }
    }
    Solution {
        status: if s.aborted {
            Status::NodeLimit
        } else {
            Status::NotFound
        },
        attacker,
        line: vec![],
        gain: 0,
        zone: vec![],
        nodes: s.nodes,
    }
}

/// Text for the protocol: `forced fork gain 2 nodes 37 line B:4,3(2) R:5,3[6] B:3,4 zone 3`.
pub fn describe(b: &Board, s: &Solution) -> String {
    let status = match s.status {
        Status::Forced => "forced",
        Status::NotFound => "none",
        Status::NodeLimit => "limit",
    };
    let mut out = format!("{} {} gain {} nodes {}", status, s.kind(), s.gain, s.nodes);
    if !s.line.is_empty() {
        out.push_str(" line");
        for st in &s.line {
            let who = if st.player == 1 { 'B' } else { 'R' };
            match st.at {
                Some(i) => {
                    let (x, y) = b.xy(i);
                    out.push_str(&format!(" {}:{},{}", who, x, y));
                }
                None => out.push_str(&format!(" {}:pass", who)),
            }
            if st.player == s.attacker && st.threats > 0 {
                out.push_str(&format!("({})", st.threats));
            }
            if st.player != s.attacker {
                out.push_str(&format!("[{}]", st.answers));
            }
        }
        out.push_str(&format!(" zone {}", s.zone.len()));
    }
    out
}
