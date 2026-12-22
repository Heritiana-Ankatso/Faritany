//! The text protocol (see engine/README.md), shared by the native program
//! (stdin/stdout) and the WebAssembly build (`wasm.rs`).

use crate::board::Board;
use crate::search::{search, Config};
use crate::tactics::{capture_points, describe, solve, straight_runs, SolveConfig};

/// One engine: settings and the current board.
pub struct Engine {
    pub cfg: Config,
    pub board: Board,
    /// Statistics of the last search, for `lastsearch`.
    last: String,
    /// Every root move of the last search, for `rootstats`.
    root: String,
    /// Net for `puct` (loadnet), and its settings.
    #[cfg(not(target_arch = "wasm32"))]
    net: Option<crate::nn::Net>,
    pub puct: crate::puct::PuctConfig,
}

/// The answer to one command.
pub struct Reply {
    pub ok: bool,
    pub text: String,
    /// The command was `quit`.
    pub quit: bool,
}

impl Reply {
    fn ok(text: impl Into<String>) -> Reply {
        Reply { ok: true, text: text.into(), quit: false }
    }
    fn err(text: impl Into<String>) -> Reply {
        Reply { ok: false, text: text.into(), quit: false }
    }
    /// `= text` or `? text`, then an empty line.
    pub fn render(&self) -> String {
        format!(
            "{}{}{}\n\n",
            if self.ok { "=" } else { "?" },
            if self.text.is_empty() { "" } else { " " },
            self.text
        )
    }
}

impl Default for Engine {
    fn default() -> Engine {
        Engine::new()
    }
}

impl Engine {
    pub fn new() -> Engine {
        Engine {
            cfg: Config::default(),
            board: Board::new(20, 24, false),
            last: String::new(),
            root: String::new(),
            #[cfg(not(target_arch = "wasm32"))]
            net: None,
            puct: crate::puct::PuctConfig { visits: 0, ..Default::default() },
        }
    }

    /// Handle one command line. Blank lines give `None`.
    pub fn handle(&mut self, line: &str) -> Option<Reply> {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.is_empty() {
            return None;
        }
        let num = |k: usize| parts.get(k).and_then(|s| s.parse::<u64>().ok());
        let board = &mut self.board;
        Some(match parts[0] {
            "name" => Reply::ok("faritany-draft"),
            "version" => Reply::ok(env!("CARGO_PKG_VERSION")),
            "newgame" => match (num(1), num(2)) {
                (Some(w), Some(h)) if (3..=99).contains(&w) && (3..=99).contains(&h) => {
                    let again = num(3).unwrap_or(0) == 1;
                    let make = if num(4) == Some(1) { Board::with_cross } else { Board::new };
                    *board = make(w as usize, h as usize, again);
                    Reply::ok("")
                }
                _ => Reply::err("usage: newgame W H [again 0|1] [cross 0|1]"),
            },
            "play" => match (num(1), num(2)) {
                (Some(x), Some(y)) => match board.index(x as usize, y as usize) {
                    Some(i) => match board.play(i) {
                        Ok(_) => Reply::ok(""),
                        Err(e) => Reply::err(e),
                    },
                    None => Reply::err("off the board"),
                },
                _ => Reply::err("usage: play X Y"),
            },
            "genmove" | "bestmove" => {
                let apply = parts[0] == "genmove";
                if board.over {
                    return Some(Reply::err("game over"));
                }
                #[cfg(not(target_arch = "wasm32"))]
                if self.puct.visits > 0 {
                    if let Some(net) = &self.net {
                        let r = crate::puct::search(board, net, &self.puct, &[]);
                        return Some(match r.best {
                            Some(i) => {
                                let (x, y) = board.xy(i);
                                if apply {
                                    let _ = board.play(i);
                                }
                                self.last = format!("puct visits {} value {:.3}", self.puct.visits, r.value);
                                Reply::ok(format!("{} {}", x, y))
                            }
                            None => Reply::err("no move"),
                        });
                    }
                }
                let r = search(board, &self.cfg);
                match r.best {
                    Some(i) => {
                        let (x, y) = board.xy(i);
                        if apply {
                            let _ = board.play(i);
                        }
                        let info: Vec<String> = r
                            .top
                            .iter()
                            .map(|&(m, v, w)| {
                                let (mx, my) = board.xy(m);
                                format!("{},{}:{}:{:.2}", mx, my, v, w)
                            })
                            .collect();
                        self.last = format!("playouts {} top {}", r.playouts, info.join(" "));
                        let root: Vec<String> = r
                            .root
                            .iter()
                            .map(|&(m, v, w, e)| {
                                let (mx, my) = board.xy(m);
                                format!("{},{}:{}:{:.4}:{:.4}", mx, my, v, w, e)
                            })
                            .collect();
                        self.root = format!("playouts {} moves {}", r.playouts, root.join(" "));
                        #[cfg(not(target_arch = "wasm32"))]
                        eprintln!("{}", self.last);
                        Reply::ok(format!("{} {}", x, y))
                    }
                    None => Reply::err("no move"),
                }
            }
            "lastsearch" => Reply::ok(self.last.clone()),
            "levels" => Reply::ok(crate::search::LEVELS.to_string()),
            "levelinfo" => match num(1) {
                Some(n) if (1..=crate::search::LEVELS as u64).contains(&n) => {
                    let l = crate::search::LEVEL_TABLE[n as usize - 1];
                    let (net_moves, reach) = l.nets.unwrap_or((0, 0));
                    Reply::ok(format!(
                        "threats {} reads {} nets {} reach {} playouts {} time {} threads {}",
                        l.threats as u8, l.reads, net_moves, reach, l.playouts, l.time_ms, l.threads
                    ))
                }
                _ => Reply::err("usage: levelinfo N"),
            },
            "rootstats" => Reply::ok(self.root.clone()),
            #[cfg(not(target_arch = "wasm32"))]
            "neteval" => {
                // neteval PATH: value and best points of a net file for this position.
                match parts.get(1).map(|p| std::fs::read(p)) {
                    Some(Ok(bytes)) => match crate::nn::Net::from_bytes(&bytes) {
                        Ok(net) => {
                            let (pol, v) = net.eval(board);
                            let mut idx: Vec<usize> = (0..pol.len()).filter(|&i| board.is_free(i)).collect();
                            idx.sort_by(|&a, &b| pol[b].partial_cmp(&pol[a]).unwrap());
                            let top: Vec<String> = idx
                                .iter()
                                .take(5)
                                .map(|&i| format!("{},{}:{:.2}", i % board.w, i / board.w, pol[i]))
                                .collect();
                            Reply::ok(format!("value {:.3} top {}", v, top.join(" ")))
                        }
                        Err(e) => Reply::err(e),
                    },
                    _ => Reply::err("usage: neteval PATH"),
                }
            }
            #[cfg(not(target_arch = "wasm32"))]
            "loadnet" => match parts.get(1).map(|p| std::fs::read(p)) {
                Some(Ok(bytes)) => match crate::nn::Net::from_bytes(&bytes) {
                    Ok(n) => {
                        self.net = Some(n);
                        Reply::ok("")
                    }
                    Err(e) => Reply::err(e),
                },
                _ => Reply::err("usage: loadnet PATH"),
            },
            "state" => {
                // state: W H turn last dots territory (one digit per point), for nn/label.py
                let digits = |v: &Vec<u8>| v.iter().map(|&d| (b'0' + d) as char).collect::<String>();
                let last = if board.last[0] == usize::MAX { -1 } else { board.last[0] as i64 };
                Reply::ok(format!(
                    "{} {} {} {} {} {}",
                    board.w,
                    board.h,
                    board.turn,
                    last,
                    digits(&board.dots),
                    digits(&board.territory)
                ))
            }
            "ringgaps" => {
                let g = crate::search::ring_gaps(board, board.turn);
                Reply::ok(
                    g.iter()
                        .map(|&(m, n, _)| format!("{},{}:{}", m % board.w, m / board.w, n))
                        .collect::<Vec<_>>()
                        .join(" "),
                )
            }
            "tune" => {
                // tune NAME VALUE: float search parameters, for experiments.
                let v = parts.get(2).and_then(|t| t.parse::<f32>().ok());
                let cfg = &mut self.cfg;
                match (parts.get(1).copied(), v) {
                    (Some("margin_w"), Some(v)) => cfg.margin_w = v,
                    (Some("margin_s"), Some(v)) => cfg.margin_s = v,
                    (Some("local_p"), Some(v)) => cfg.local_p = v,
                    (Some("puct_visits"), Some(v)) => self.puct.visits = v as usize,
                    (Some("puct_c"), Some(v)) => self.puct.cpuct = v,
                    (Some("puct_k"), Some(v)) => self.puct.top_k = v as usize,
                    (Some("safety"), Some(v)) => cfg.safety = v > 0.5,
                    (Some("local_own"), Some(v)) => cfg.local_own = v,
                    (Some("local_r"), Some(v)) => cfg.local_r = v as usize,
                    (Some("uct_c"), Some(v)) => cfg.uct_c = v,
                    (Some("rave_k"), Some(v)) => cfg.rave_k = v,
                    (Some("expand_after"), Some(v)) => cfg.expand_after = v as u32,
                    (Some("playout_radius"), Some(v)) => cfg.playout_radius = v as usize,
                    (Some("encircle"), Some(v)) => cfg.encircle_w = v,
                    (Some("encircle_limit"), Some(v)) => cfg.encircle_limit = v as usize,
                    (Some("encircle_attack"), Some(v)) => cfg.encircle_attack = v,
                    _ => return Some(Reply::err("usage: tune margin_w|margin_s|encircle|encircle_limit|uct_c|rave_k|expand_after|playout_radius VALUE")),
                }
                Reply::ok("")
            }
            "set" => {
                let cfg = &mut self.cfg;
                let ok = match (parts.get(1).copied(), num(2)) {
                    (Some("level"), Some(v)) if (1..=crate::search::LEVELS as u64).contains(&v) => {
                        let seed = cfg.seed;
                        *cfg = Config::level(v as u32);
                        cfg.seed = seed;
                        true
                    }
                    (Some("share"), Some(v)) if v >= 1 => {
                        cfg.share = v as usize;
                        true
                    }
                    (Some("time"), Some(v)) => {
                        cfg.time_ms = v;
                        true
                    }
                    (Some("playouts"), Some(v)) => {
                        cfg.playouts = v;
                        true
                    }
                    (Some("threads"), Some(v)) if v >= 1 => {
                        cfg.threads = v as usize;
                        true
                    }
                    (Some("seed"), Some(v)) => {
                        cfg.seed = v;
                        true
                    }
                    (Some("tactics"), Some(v)) => {
                        cfg.tactics = v as u32;
                        true
                    }
                    (Some("solvermoves"), Some(v)) if (1..=6).contains(&v) => {
                        cfg.solver_moves = v as usize;
                        true
                    }
                    (Some("counterthreats"), Some(v)) if v <= 1 => {
                        cfg.counter_threats = v == 1;
                        true
                    }
                    (Some("solvernodes"), Some(v)) => {
                        cfg.solver_nodes = v;
                        true
                    }
                    (Some("radius"), Some(v)) => {
                        cfg.radius = v as usize;
                        true
                    }
                    _ => false,
                };
                if ok {
                    Reply::ok("")
                } else {
                    Reply::err(
                        "usage: set level|time|playouts|threads|share|seed|radius|tactics|solvermoves|solvernodes N",
                    )
                }
            }
            "put" => match (num(1), num(2), num(3)) {
                // put X Y P: set up a position (no capture is resolved)
                (Some(x), Some(y), Some(p)) => match board.index(x as usize, y as usize) {
                    Some(i) => match board.put(i, p as u8) {
                        Ok(()) => Reply::ok(""),
                        Err(e) => Reply::err(e),
                    },
                    None => Reply::err("off the board"),
                },
                _ => Reply::err("usage: put X Y 1|2"),
            },
            "toplay" => match num(1) {
                Some(p) if p == 1 || p == 2 => {
                    board.turn = p as u8;
                    Reply::ok("")
                }
                _ => Reply::err("usage: toplay 1|2"),
            },
            "threats" => {
                let mut parts_out = Vec::new();
                for p in [1u8, 2] {
                    let list: Vec<String> = capture_points(board, p)
                        .iter()
                        .map(|c| {
                            let (x, y) = board.xy(c.at);
                            format!("{},{}:{}", x, y, c.dots)
                        })
                        .collect();
                    parts_out.push(format!("{}: {}", p, list.join(" ")));
                }
                Reply::ok(parts_out.join("; "))
            }
            "encircle" => {
                // encircle [LIMIT]: large encirclements for both sides, then the root priors.
                let limit = num(1).unwrap_or(8) as usize;
                let mut lines = Vec::new();
                for p in [board.turn, crate::board::other(board.turn)] {
                    for t in crate::encircle::targets(board, p, limit, 1) {
                        let pts: Vec<String> = t.cut.iter().map(|&c| format!("{}-{}", c % board.w + 1, c / board.w + 1)).collect();
                        lines.push(format!("{} encloses {} dots with {}: {}", if p == 1 { "blue" } else { "red" }, t.dots, t.cut.len(), pts.join(" ")));
                    }
                }
                let mut pr = crate::encircle::priors(board, board.turn, limit, 3, 1.0, 1.0);
                pr.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
                let pts: Vec<String> = pr.iter().take(12).map(|&(c, n, _)| format!("{}-{}:{:.1}", c % board.w + 1, c / board.w + 1, n)).collect();
                lines.push(format!("priors {}", pts.join(" ")));
                Reply::ok(&lines.join("\n"))
            }
            "solve" => {
                // solve [moves N] [gain G] [target X Y] [for P] [nodes K] [quiet R] [answer 0|1] [wide R]
                let mut cfg = SolveConfig::default();
                let mut attacker = board.turn;
                let mut k = 1;
                let mut ok = true;
                while k < parts.len() {
                    match (parts[k], num(k + 1)) {
                        ("moves", Some(v)) if (1..=8).contains(&v) => cfg.moves = v as usize,
                        ("gain", Some(v)) if v >= 1 => cfg.min_gain = v as i32,
                        ("for", Some(v)) if v == 1 || v == 2 => attacker = v as u8,
                        ("nodes", Some(v)) if v >= 1 => cfg.node_limit = v,
                        ("quiet", Some(v)) if v <= 8 => cfg.quiet = Some(v as usize),
                        ("answer", Some(v)) if v <= 1 => cfg.defender_first = v == 1,
                        ("wide", Some(v)) if v <= 10 => cfg.wide = Some(v as usize),
                        ("target", Some(x)) => {
                            match num(k + 2).and_then(|y| board.index(x as usize, y as usize)) {
                                Some(i) => {
                                    cfg.target = Some(i);
                                    k += 1;
                                }
                                None => ok = false,
                            }
                        }
                        _ => ok = false,
                    }
                    k += 2;
                }
                if !ok || board.over {
                    Reply::err(
                        "usage: solve [moves N] [gain G] [target X Y] [for 1|2] [nodes K] [quiet R] [answer 0|1] [wide R]",
                    )
                } else {
                    let s = solve(board, attacker, &cfg);
                    Reply::ok(describe(board, &s))
                }
            }
            "features" => match (num(1), num(2)) {
                (Some(x), Some(y)) => match board.index(x as usize, y as usize) {
                    Some(i) => {
                        let enemy = if num(3) == Some(1) || num(3) == Some(2) {
                            3 - num(3).unwrap() as u8
                        } else {
                            3 - board.turn
                        };
                        let r = straight_runs(board, i, enemy);
                        Reply::ok(format!("along {:?} across {:?} group {}", r.along, r.across, r.group))
                    }
                    None => Reply::err("off the board"),
                },
                _ => Reply::err("usage: features X Y [for 1|2]"),
            },
            "score" => Reply::ok(format!("{} {}", board.score[1], board.score[2])),
            "turn" => Reply::ok(board.turn.to_string()),
            "showboard" => Reply::ok(format!("\n{}", board.picture().trim_end())),
            "quit" => Reply { ok: true, text: String::new(), quit: true },
            _ => Reply::err("unknown command"),
        })
    }
}
