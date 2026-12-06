//! Strength levels on positions with known answers: what each level sees.
use faritany_engine::board::Board;
use faritany_engine::search::{search, Config, LEVELS, LEVEL_TABLE};
use faritany_engine::tactics::{capture_points, solve, threat_moves, SolveConfig, Status};

/// '.' empty, 'x' Blue, 'o' Red; dots are set directly.
fn board(rows: &[&str], turn: u8) -> Board {
    let mut b = Board::new(rows[0].len(), rows.len(), false);
    for (y, r) in rows.iter().enumerate() {
        for (x, c) in r.chars().enumerate() {
            let p = match c {
                'x' => 1,
                'o' => 2,
                _ => 0,
            };
            if p != 0 {
                b.put(y * b.w + x, p).unwrap();
            }
        }
    }
    b.turn = turn;
    b
}

/// The level's settings with at most two threads, so the tests stay quick.
fn level(n: u32) -> Config {
    let mut c = Config::level(n);
    c.threads = c.threads.min(2);
    c.time_ms = 0; // budget by random games only: the same answer on any machine
    c
}

fn forced(b: &Board, p: u8, moves: usize) -> bool {
    let cfg = SolveConfig { moves, ..SolveConfig::default() };
    solve(b, p, &cfg).status == Status::Forced
}

/// A direct threat: Blue closes the Red dot at (5,5) with one dot, at (6,5).
const DIRECT: [&str; 11] = [
    "...........",
    ".o.......x.",
    "...........",
    "...........",
    ".....x.....",
    "....xo.....",
    ".....x.....",
    "...........",
    "...........",
    ".o.......x.",
    "...........",
];

#[test]
fn every_level_captures_and_blocks() {
    for n in 1..=LEVELS as u32 {
        let cfg = level(n);
        let mut take = board(&DIRECT, 1);
        let points: Vec<usize> = capture_points(&mut take, 1).iter().map(|c| c.at).collect();
        let best = search(&take, &cfg).best.unwrap();
        assert!(points.contains(&best), "level {n} takes");
        // Red to move blocks: after its move Blue has no capture left.
        let block = board(&DIRECT, 2);
        let mut after = block.clone();
        let mv = search(&block, &cfg).best.unwrap();
        after.play(mv).unwrap();
        assert!(capture_points(&mut after, 1).is_empty(), "level {n} blocks: played {:?}", block.xy(mv));
    }
}

/// One Blue move at (5,4) forms two capture points around the Red dots at
/// (4,4) and (6,4) (*mampisafidy*): an incoming pattern, not yet on the board.
/// Elsewhere the game goes on, with its own chances for both.
const INCOMING_FORK: [&str; 16] = [
    "................",
    "................",
    "..........o.....",
    "....x.x..oxx....",
    "...xo.ox..ox....",
    "..........o.x...",
    "...o..x.........",
    "..o..x..x.......",
    "...ox....o......",
    "....o..xo.......",
    "......o.........",
    "..........x.o...",
    ".........o.x....",
    "................",
    "................",
    "................",
];

/// How many of `seeds` searches of level `n` play a move that leaves Blue no
/// forced capture in `moves` moves.
fn prevents(b: &Board, n: u32, seeds: u64, moves: usize) -> u64 {
    (0..seeds)
        .filter(|&k| {
            let mut cfg = level(n);
            cfg.seed = 1000 + k;
            let mut after = b.clone();
            after.play(search(b, &cfg).best.unwrap()).unwrap();
            !forced(&after, 1, moves)
        })
        .count() as u64
}

#[test]
fn incoming_fork_is_prevented_from_level_4() {
    let b = board(&INCOMING_FORK, 2);
    assert!(forced(&b, 1, 2) && !forced(&b, 1, 1), "the position: a fork one move away");
    for n in 1..=LEVELS as u32 {
        let seeds = if n <= 4 { 10 } else { 4 };
        let k = prevents(&b, n, seeds, 2);
        eprintln!("incoming fork, level {n}: prevented {k} of {seeds}");
        if LEVEL_TABLE[n as usize - 1].reads >= 2 {
            assert_eq!(k, seeds, "level {n} always prevents it");
        } else {
            // Not known: only found now and then by searching.
            assert!(k * 2 <= seeds, "level {n} prevents it {k} times of {seeds}");
        }
    }
}

/// From a real game: Blue threatens at (4,7), Red must answer at (4,6), then
/// Blue's (3,6) forms two capture points: a fork two preparations away.
const LONG_SIGHTED: [&str; 13] = [
    ".............",
    ".............",
    ".....o.......",
    ".............",
    "....xxxo.....",
    ".....xoo.....",
    ".....oxxo....",
    ".....ox......",
    ".....xx......",
    ".............",
    "........o....",
    ".............",
    ".............",
];

#[test]
fn long_sighted_fork_is_prevented_from_level_5() {
    let b = board(&LONG_SIGHTED, 2);
    assert!(forced(&b, 1, 3) && !forced(&b, 1, 2), "the position: a fork two moves away");
    for n in 1..=LEVELS as u32 {
        let seeds = if n <= 4 { 10 } else { 4 };
        let k = prevents(&b, n, seeds, 3);
        eprintln!("long-sighted fork, level {n}: prevented {k} of {seeds}");
        if LEVEL_TABLE[n as usize - 1].reads >= 3 {
            assert_eq!(k, seeds, "level {n} always prevents it");
        }
    }
}

#[test]
fn own_fork_is_played_from_level_4() {
    let b = board(&INCOMING_FORK, 1);
    let fork = b.index(5, 4).unwrap();
    for n in 4..=LEVELS as u32 {
        let best = search(&b, &level(n)).best.unwrap();
        // The fork itself, or the start of another forced capture it read.
        let reads = LEVEL_TABLE[n as usize - 1].reads;
        let line = solve(&b, 1, &SolveConfig { moves: reads, node_limit: 80_000, ..SolveConfig::default() });
        assert!(best == fork || line.line.first().and_then(|s| s.at) == Some(best), "level {n}: {:?}", b.xy(best));
    }
}

#[test]
fn threat_moves_are_captures_two_moves_away() {
    // Blue can threaten the Red dot from either open side.
    let b = board(&[".......", "..x....", ".xo....", ".......", "......."], 1);
    let all: Vec<usize> = (0..b.len()).collect();
    let mut t: Vec<(usize, usize)> = threat_moves(&b, 1, &all).iter().map(|&m| b.xy(m)).collect();
    t.sort();
    assert!(t.contains(&(3, 2)) && t.contains(&(2, 3)), "{t:?}");
    assert!(!t.contains(&(5, 4)));
}

#[test]
fn levels_grow() {
    for w in LEVEL_TABLE.windows(2) {
        assert!(w[1].playouts >= w[0].playouts);
        assert!(w[1].reads >= w[0].reads);
        assert!(w[1].threats >= w[0].threats);
        assert!(w[1].time_ms >= w[0].time_ms);
    }
}

/// The race along a wall (docs/lessons/race.md), owner's position B with Red's
/// corner protected at (9,6): Blue broke in at (11,6) beside a straight Red row
/// of `wall` dots from (11,7); Red capped at (11,5), Blue stepped to (12,6),
/// then `stage` more caps and steps. Red to move.
fn race(wall: usize, stage: usize) -> (Board, usize) {
    let mut b = Board::new(28, 18, false);
    for (x, y) in [(10, 7), (9, 8), (9, 9), (9, 10), (11, 6)] {
        b.put(b.index(x, y).unwrap(), 1).unwrap();
    }
    for (x, y) in [(10, 6), (9, 6)].into_iter().chain((0..wall).map(|k| (11 + k, 7))) {
        b.put(b.index(x, y).unwrap(), 2).unwrap();
    }
    b.turn = 2;
    let mut head = 0;
    for k in 0..=stage {
        b.play(b.index(11 + k, 5).unwrap()).unwrap();
        head = b.index(12 + k, 6).unwrap();
        b.play(head).unwrap();
    }
    (b, head)
}

/// After Red's move `m`, can Red still net the runner whatever Blue does?
fn nets_after(b: &Board, m: usize, head: usize) -> bool {
    let mut after = b.clone();
    after.play(m).unwrap();
    let cfg = SolveConfig {
        moves: 4,
        quiet: Some(3),
        target: Some(head),
        node_limit: 400_000,
        defender_first: true,
        ..SolveConfig::default()
    };
    solve(&after, 2, &cfg).status == Status::Forced
}

/// A level with its knowledge but at most 4000 random games, for the slower
/// tests (the knowledge is what they check; full budgets give the same moves).
fn quick(n: u32) -> Config {
    let mut c = level(n);
    c.playouts = c.playouts.min(4000);
    c
}

#[test]
fn race_nets_from_level_5() {
    for (wall, stage) in [(4, 0), (6, 1), (6, 2)] {
        let (b, head) = race(wall, stage);
        for n in 1..=LEVELS as u32 {
            let m = search(&b, &quick(n)).best.unwrap();
            let (hx, _) = b.xy(head);
            let (mx, my) = b.xy(m);
            let what = if my == 5 && mx >= hx { format!("jump {}", mx - hx) } else { format!("{:?}", (mx, my)) };
            let nets = nets_after(&b, m, head);
            eprintln!("race wall {wall} stage {stage}, level {n}: {what} {}", if nets { "nets" } else { "lets it run" });
            if LEVEL_TABLE[n as usize - 1].nets.is_some() {
                assert!(nets, "level {n} nets the runner (wall {wall}, stage {stage})");
            }
        }
    }
}

#[test]
fn break_in_is_avoided_from_level_5_when_the_wall_is_long() {
    // Blue to move, before the break-in at (11,6).
    for wall in [2, 4] {
        let b = {
            let mut c = Board::new(28, 18, false);
            for (x, y) in [(10, 7), (9, 8), (9, 9), (9, 10)] {
                c.put(c.index(x, y).unwrap(), 1).unwrap();
            }
            for (x, y) in [(10, 6), (9, 6)].into_iter().chain((0..wall).map(|k| (11 + k, 7))) {
                c.put(c.index(x, y).unwrap(), 2).unwrap();
            }
            c.turn = 1;
            c
        };
        let brk = b.index(11, 6).unwrap();
        for n in 1..=LEVELS as u32 {
            let m = search(&b, &quick(n)).best.unwrap();
            eprintln!("break-in, wall {wall}, level {n}: plays {:?}", b.xy(m));
            if wall >= 4 && LEVEL_TABLE[n as usize - 1].nets.is_some() {
                assert_ne!(m, brk, "level {n} does not break in beside a wall of {wall}");
            }
        }
    }
}

/// The score utility steers the search but `root` keeps the pure win rate, and
/// the direct capture is still found.
#[test]
fn score_utility_keeps_pure_rates_and_finds_the_capture() {
    let b = board(&DIRECT, 1);
    for weight in [0.0f32, 0.5] {
        let mut c = level(4);
        c.playouts = 3000;
        c.score_weight = weight;
        let r = search(&b, &c);
        assert_eq!(r.best.map(|m| b.xy(m)), Some((6, 5)), "weight {weight}");
        for &(_, v, rate, value) in &r.root {
            assert!((0.0..=1.0).contains(&rate), "rate {rate}");
            assert!((0.0..=1.0).contains(&value), "value {value}");
            let _ = v;
        }
        // Visited moves report win/draw/loss counts only: a multiple of one half.
        let top = r.root.iter().find(|t| t.1 >= 50).unwrap();
        let wins = top.2 * top.1 as f32;
        assert!((wins * 2.0 - (wins * 2.0).round()).abs() < 0.05, "wins {wins} not half-integral");
    }
}
