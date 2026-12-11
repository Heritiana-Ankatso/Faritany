//! Text protocol (see engine/README.md) and helper commands.
//!
//!   faritany-engine                 read protocol commands on stdin
//!   faritany-engine randgames N S   print N random games (seed S) for the
//!                                   cross-check with the TypeScript core
//!   faritany-engine bench W H MS [TACTICS] [MOVES]   speed of one search after
//!                                   MOVES random opening moves
//!   faritany-engine levelbench W H MOVES [THREADS]   time of one move at each
//!                                   level after MOVES moves of level 2 self-play

use faritany_engine::board::{other, Board};
use faritany_engine::protocol::Engine;
use faritany_engine::search::{candidates, search, Config, Rng};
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
        Some("levelbench") => {
            let w = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(20);
            let h = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(24);
            let opening = args.get(4).and_then(|s| s.parse().ok()).unwrap_or(100);
            let threads = args.get(5).and_then(|s| s.parse().ok()).unwrap_or(1);
            levelbench(w, h, opening, threads);
        }
        Some("selfplay") => {
            // selfplay W H GAMES PLAYOUTS SEED OUT [THREADS]: positions with the search's
            // visit counts and the final result, for training a net (nn/train_net.py).
            let g = |k: usize, d: u64| args.get(k).and_then(|s| s.parse().ok()).unwrap_or(d);
            selfplay(
                g(2, 13) as usize,
                g(3, 13) as usize,
                g(4, 10),
                g(5, 3000),
                g(6, 1),
                args.get(7).cloned().unwrap_or("selfplay.txt".into()),
                g(8, 4),
            );
        }
        _ => protocol(),
    }
}

fn protocol() {
    let stdin = io::stdin();
    let mut out = io::stdout();
    let mut engine = Engine::new();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let Some(reply) = engine.handle(&line) else { continue };
        let _ = out.write_all(reply.render().as_bytes());
        let _ = out.flush();
        if reply.quit {
            break;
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

fn levelbench(w: usize, h: usize, opening: usize, threads: usize) {
    use faritany_engine::search::LEVELS;
    let mut b = Board::new(w, h, false);
    let mut cfg = Config::level(2);
    cfg.time_ms = 0;
    for k in 0..opening {
        if b.over {
            break;
        }
        cfg.seed = k as u64;
        let m = search(&b, &cfg).best.unwrap();
        b.play(m).unwrap();
    }
    println!("{}x{} after {} moves, {} free points", w, h, opening, b.free);
    for level in 1..=LEVELS as u32 {
        let mut c = Config::level(level);
        c.threads = threads;
        c.time_ms = 0;
        let t = faritany_engine::clock::now_ms();
        let r = search(&b, &c);
        let all = faritany_engine::clock::now_ms() - t;
        // The same with a single random game: the time spent reading.
        c.playouts = 1;
        let t = faritany_engine::clock::now_ms();
        search(&b, &c);
        let reading = faritany_engine::clock::now_ms() - t;
        // Reading time of each kind of knowledge on its own.
        let mut parts = Vec::new();
        for (bit, name) in [(2, "forced"), (4, "threats"), (8, "nets")] {
            if c.tactics & bit != 0 {
                let mut d = c.clone();
                d.tactics = bit;
                let t = faritany_engine::clock::now_ms();
                search(&b, &d);
                parts.push(format!("{} {:.0}", name, faritany_engine::clock::now_ms() - t));
            }
        }
        println!(
            "level {}: {:.0} ms ({:.0} ms reading: {}), {} random games",
            level,
            all,
            reading,
            parts.join(", "),
            r.playouts
        );
    }
}

/// Self-play for net training. One line per position:
/// `W H turn last diff dots territory policy` where `dots` and `territory` have
/// one digit per point (row by row; territory = the player whose captured area
/// it lies in), `diff` is the final score of Blue minus Red, and `policy` is
/// `point:visits,...` of the search. The first moves are sampled from the
/// visits (temperature 1) for variety, later ones are the best move.
fn selfplay(w: usize, h: usize, games: u64, playouts: u64, seed: u64, out: String, threads: u64) {
    let per = (games + threads - 1) / threads;
    let outs: Vec<String> = std::thread::scope(|s| {
        let hs: Vec<_> = (0..threads)
            .map(|t| {
                s.spawn(move || {
                    let mut text = String::new();
                    let mut rng = Rng::new(seed * 1000 + t);
                    for _ in 0..per {
                        let mut b = Board::with_cross(w, h, false);
                        for _ in 0..2 {
                            let c = candidates(&b, 2);
                            let i = c[rng.below(c.len())];
                            b.play(i).unwrap();
                        }
                        let mut cfg = Config::default();
                        cfg.playouts = playouts;
                        cfg.time_ms = 0;
                        cfg.threads = 1;
                        let mut lines: Vec<String> = Vec::new();
                        let mut ply = 0;
                        while !b.over {
                            cfg.seed = rng.next();
                            let r = search(&b, &cfg);
                            let Some(best) = r.best else { break };
                            let tot: f32 = r.root.iter().map(|t| t.1 as f32).sum();
                            let pol: Vec<String> = r
                                .root
                                .iter()
                                .filter(|t| t.1 > 0)
                                .map(|t| format!("{}:{}", t.0, t.1))
                                .collect();
                            let digits = |v: &Vec<u8>| v.iter().map(|&d| (b'0' + d) as char).collect::<String>();
                            let last = if b.last[0] == usize::MAX { -1 } else { b.last[0] as i64 };
                            lines.push(format!(
                                "{} {} {} {} @ {} {} {}",
                                w,
                                h,
                                b.turn,
                                last,
                                digits(&b.dots),
                                digits(&b.territory),
                                pol.join(",")
                            ));
                            let mut mv = best;
                            if ply < 24 && tot > 0.0 {
                                let mut x = (rng.next() >> 40) as f32 / 16777216.0 * tot;
                                for t in r.root.iter().filter(|t| t.1 > 0) {
                                    if x < t.1 as f32 {
                                        mv = t.0;
                                        break;
                                    }
                                    x -= t.1 as f32;
                                }
                            }
                            if b.play(mv).is_err() {
                                break;
                            }
                            ply += 1;
                        }
                        let diff = b.score[1] as i64 - b.score[2] as i64;
                        for l in lines {
                            text.push_str(&l.replacen('@', &diff.to_string(), 1));
                            text.push('\n');
                        }
                    }
                    text
                })
            })
            .collect();
        hs.into_iter().map(|h| h.join().unwrap()).collect()
    });
    std::fs::write(out, outs.concat()).unwrap();
}
