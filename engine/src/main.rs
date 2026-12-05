//! Text protocol (see engine/README.md) and helper commands.
//!
//!   faritany-engine                 read protocol commands on stdin
//!   faritany-engine randgames N S   print N random games (seed S) for the
//!                                   cross-check with the TypeScript core
//!   faritany-engine bench W H MS [TACTICS] [MOVES]   speed of one search after
//!                                   MOVES random opening moves

use faritany_engine::board::{other, Board};
use faritany_engine::search::{candidates, search, Config, Rng};
use faritany_engine::tactics::{capture_points, describe, solve, straight_runs, SolveConfig};
use std::io::{self, BufRead, Write};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(|s| s.as_str()) {
        Some("randgames") => {
            let n: usize = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(100);
            let seed: u64 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(1);
            randgames(n, seed);
        }
        Some("bench") => {
            let w = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(20);
            let h = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(24);
            let ms = args.get(4).and_then(|s| s.parse().ok()).unwrap_or(1000);
            let tactics = args.get(5).and_then(|s| s.parse().ok()).unwrap_or(0);
            let opening = args.get(6).and_then(|s| s.parse().ok()).unwrap_or(12);
            bench(w, h, ms, tactics, opening);
        }
        _ => protocol(),
    }
}

fn respond(out: &mut impl Write, ok: bool, text: &str) {
    let _ = write!(
        out,
        "{}{}{}\n\n",
        if ok { "=" } else { "?" },
        if text.is_empty() { "" } else { " " },
        text
    );
    let _ = out.flush();
}

fn protocol() {
    let stdin = io::stdin();
    let mut out = io::stdout();
    let mut cfg = Config::default();
    let mut board = Board::new(20, 24, false);
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.is_empty() {
            continue;
        }
        let num = |k: usize| parts.get(k).and_then(|s| s.parse::<u64>().ok());
        match parts[0] {
            "name" => respond(&mut out, true, "faritany-draft"),
            "version" => respond(&mut out, true, env!("CARGO_PKG_VERSION")),
            "newgame" => match (num(1), num(2)) {
                (Some(w), Some(h)) if (3..=99).contains(&w) && (3..=99).contains(&h) => {
                    let again = num(3).unwrap_or(0) == 1;
                    let make = if num(4) == Some(1) {
                        Board::with_cross
                    } else {
                        Board::new
                    };
                    board = make(w as usize, h as usize, again);
                    respond(&mut out, true, "");
                }
                _ => respond(
                    &mut out,
                    false,
                    "usage: newgame W H [again 0|1] [cross 0|1]",
                ),
            },
            "play" => match (num(1), num(2)) {
                (Some(x), Some(y)) => match board.index(x as usize, y as usize) {
                    Some(i) => match board.play(i) {
                        Ok(_) => respond(&mut out, true, ""),
                        Err(e) => respond(&mut out, false, &e),
                    },
                    None => respond(&mut out, false, "off the board"),
                },
                _ => respond(&mut out, false, "usage: play X Y"),
            },
            "genmove" | "bestmove" => {
                let apply = parts[0] == "genmove";
                if board.over {
                    respond(&mut out, false, "game over");
                    continue;
                }
                let r = search(&board, &cfg);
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
                        eprintln!("playouts {} top {}", r.playouts, info.join(" "));
                        respond(&mut out, true, &format!("{} {}", x, y));
                    }
                    None => respond(&mut out, false, "no move"),
                }
            }
            "set" => {
                let v = num(2);
                let ok = match (parts.get(1).copied(), v) {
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
                respond(
                    &mut out,
                    ok,
                    if ok {
                        ""
                    } else {
                        "usage: set time|playouts|threads|seed|radius|tactics|solvermoves|solvernodes N"
                    },
                );
            }
            "put" => match (num(1), num(2), num(3)) {
                // put X Y P: set up a position (no capture is resolved)
                (Some(x), Some(y), Some(p)) => match board.index(x as usize, y as usize) {
                    Some(i) => match board.put(i, p as u8) {
                        Ok(()) => respond(&mut out, true, ""),
                        Err(e) => respond(&mut out, false, &e),
                    },
                    None => respond(&mut out, false, "off the board"),
                },
                _ => respond(&mut out, false, "usage: put X Y 1|2"),
            },
            "toplay" => match num(1) {
                Some(p) if p == 1 || p == 2 => {
                    board.turn = p as u8;
                    respond(&mut out, true, "");
                }
                _ => respond(&mut out, false, "usage: toplay 1|2"),
            },
            "threats" => {
                let mut parts_out = Vec::new();
                for p in [1u8, 2] {
                    let list: Vec<String> = capture_points(&mut board, p)
                        .iter()
                        .map(|c| {
                            let (x, y) = board.xy(c.at);
                            format!("{},{}:{}", x, y, c.dots)
                        })
                        .collect();
                    parts_out.push(format!("{}: {}", p, list.join(" ")));
                }
                respond(&mut out, true, &parts_out.join("; "));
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
                    respond(
                        &mut out,
                        false,
                        "usage: solve [moves N] [gain G] [target X Y] [for 1|2] [nodes K] [quiet R] [answer 0|1] [wide R]",
                    );
                } else {
                    let s = solve(&board, attacker, &cfg);
                    respond(&mut out, true, &describe(&board, &s));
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
                        let r = straight_runs(&board, i, enemy);
                        respond(
                            &mut out,
                            true,
                            &format!(
                                "along {:?} across {:?} group {}",
                                r.along, r.across, r.group
                            ),
                        );
                    }
                    None => respond(&mut out, false, "off the board"),
                },
                _ => respond(&mut out, false, "usage: features X Y [for 1|2]"),
            },
            "score" => respond(
                &mut out,
                true,
                &format!("{} {}", board.score[1], board.score[2]),
            ),
            "turn" => respond(&mut out, true, &board.turn.to_string()),
            "showboard" => {
                let pic = board.picture();
                respond(&mut out, true, &format!("\n{}", pic.trim_end()));
            }
            "quit" => {
                respond(&mut out, true, "");
                break;
            }
            _ => respond(&mut out, false, "unknown command"),
        }
    }
}

/// Random games for the cross-check, biased towards captures and traps.
/// Output: `G w h again cross` then one `M i state` line per move, where state is
/// `Board::state_string`. Each move is also checked against the full scan.
fn randgames(n: usize, seed: u64) {
    let mut rng = Rng::new(seed);
    let mut out = io::BufWriter::new(io::stdout());
    let mut checked = 0u64;
    for _ in 0..n {
        let big = rng.below(10) == 0;
        let w = 3 + rng.below(if big { 37 } else { 14 });
        let h = 3 + rng.below(if big { 37 } else { 14 });
        let again = rng.below(2) == 1;
        let cross = rng.below(2) == 1;
        let make = if cross { Board::with_cross } else { Board::new };
        let mut b = make(w, h, again);
        let mut full = b.clone();
        full.full_scan = true;
        writeln!(out, "G {} {} {} {}", w, h, again as u8, cross as u8).unwrap();
        let mut hist: Vec<usize> = Vec::new();
        while !b.over {
            let free: Vec<usize> = (0..b.len()).filter(|&i| b.is_free(i)).collect();
            let r = rng.below(100);
            let mut pick = None;
            if r < 40 {
                let caps: Vec<usize> = free
                    .iter()
                    .copied()
                    .filter(|&i| b.captures_at(i, b.turn) > 0)
                    .collect();
                if !caps.is_empty() {
                    pick = Some(caps[rng.below(caps.len())]);
                }
            }
            if pick.is_none() && r < 55 {
                // Walk into an enemy loop on purpose.
                let mut bb = b.clone();
                let traps: Vec<usize> = free
                    .iter()
                    .copied()
                    .filter(|&i| bb.in_enemy_enclosure(i))
                    .collect();
                if !traps.is_empty() {
                    pick = Some(traps[rng.below(traps.len())]);
                }
            }
            if pick.is_none() && r < 90 {
                let near = candidates(&b, 1);
                pick = Some(near[rng.below(near.len())]);
            }
            let i = pick.unwrap_or_else(|| free[rng.below(free.len())]);
            let before = b.picture();
            hist.push(i);
            b.play(i).unwrap();
            full.play(i).unwrap();
            let s = b.state_string();
            if s != full.state_string() {
                out.flush().unwrap();
                eprintln!("local and full scan differ: {}x{} again {} moves {:?}\nbefore\n{}local\n{}full\n{}", w, h, again, hist, before, b.picture(), full.picture());
                std::process::exit(1);
            }
            checked += 1;
            writeln!(out, "M {} {}", i, s).unwrap();
        }
    }
    out.flush().unwrap();
    eprintln!(
        "{} games, {} moves, local scan equals full scan",
        n, checked
    );
    let _ = other(1);
}

fn bench(w: usize, h: usize, ms: u64, tactics: u32, opening: usize) {
    let mut b = Board::new(w, h, false);
    let mut rng = Rng::new(7);
    for _ in 0..opening {
        let c = candidates(&b, 1);
        let i = c[rng.below(c.len())];
        b.play(i).unwrap();
    }
    let cfg = Config {
        time_ms: ms,
        tactics,
        ..Config::default()
    };
    let t = std::time::Instant::now();
    let r = search(&b, &cfg);
    let el = t.elapsed().as_secs_f64();
    println!(
        "{} playouts in {:.2}s = {:.0}/s, best {:?}",
        r.playouts,
        el,
        r.playouts as f64 / el,
        r.best.map(|i| b.xy(i))
    );
}
