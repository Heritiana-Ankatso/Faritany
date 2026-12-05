// Tactical solver on hand-made positions with known answers, and a check of
// its "forced" answers against exhaustive search on small random boards.
use faritany_engine::board::{other, Board, Player};
use faritany_engine::search::Rng;
use faritany_engine::tactics::{capture_points, net, solve, straight_runs, SolveConfig, Status};

/// '.' empty, 'x' Blue, 'o' Red; dots are set directly.
fn board(rows: &[&str], turn: u8) -> Board {
    let mut b = Board::new(rows[0].len(), rows.len(), false);
    for (y, r) in rows.iter().enumerate() {
        for (x, c) in r.chars().enumerate() {
            let i = y * b.w + x;
            b.dots[i] = match c {
                'x' => 1,
                'o' => 2,
                _ => 0,
            };
            if b.dots[i] != 0 {
                b.free -= 1;
            }
        }
    }
    b.turn = turn;
    b
}

fn cfg(moves: usize) -> SolveConfig {
    SolveConfig {
        moves,
        ..SolveConfig::default()
    }
}

fn first(b: &Board, s: &faritany_engine::tactics::Solution) -> (usize, usize) {
    b.xy(s.line[0].at.unwrap())
}

#[test]
fn immediate_capture() {
    let b = board(&[".....", "..x..", ".xo..", "..x..", "....."], 1);
    let s = solve(&b, 1, &cfg(1));
    assert_eq!(s.status, Status::Forced);
    assert_eq!(first(&b, &s), (3, 2));
    assert_eq!(s.gain, 1);
    assert_eq!(s.kind(), "capture");
    let mut bb = b.clone();
    let caps = capture_points(&mut bb, 1);
    assert_eq!(caps.len(), 1);
    assert_eq!(caps[0].dots, 1);
}

const FORK: [&str; 6] = [
    "..........",
    "..x.x.....",
    ".xo.ox....",
    "..........",
    "..........",
    "..........",
];

#[test]
fn fork_wins_in_two() {
    let b = board(&FORK, 1);
    assert_eq!(solve(&b, 1, &cfg(1)).status, Status::NotFound);
    let s = solve(&b, 1, &cfg(2));
    assert_eq!(s.status, Status::Forced, "{:?}", s);
    assert_eq!(first(&b, &s), (3, 2));
    assert_eq!(s.kind(), "fork");
    assert_eq!(s.line[0].threats, 2);
}

#[test]
fn single_threat_is_not_forced() {
    let b = board(&[".......", "..x....", ".xo....", ".......", "......."], 1);
    assert_eq!(solve(&b, 1, &cfg(2)).status, Status::NotFound);
}

#[test]
fn counter_capture_defends_the_fork() {
    // As FORK, but Red can capture Blue's dot at (2,1) by playing (3,1): the
    // fork then wins one dot and loses one, which is not a net gain.
    let b = board(
        &[
            "..o.......",
            ".ox.x.....",
            ".xo.ox....",
            "..........",
            "..........",
            "..........",
        ],
        1,
    );
    let s = solve(&b, 1, &cfg(2));
    assert_eq!(s.status, Status::NotFound, "{:?}", s);
    // Without the gain condition the fork still takes a dot.
    let mut b2 = b.clone();
    b2.play(b.index(3, 2).unwrap()).unwrap();
    b2.play(b.index(3, 1).unwrap()).unwrap(); // Red counter-captures
    assert_eq!(b2.score[2], 1);
}

#[test]
fn threat_seen_for_the_side_not_to_move() {
    // Red to move, but what does Blue threaten? A one-move capture.
    let b = board(&[".....", "..x..", ".xo..", "..x..", "....."], 2);
    let s = solve(&b, 1, &cfg(1));
    assert_eq!(s.status, Status::Forced);
}

#[test]
fn target_must_be_captured() {
    let b = board(&FORK, 1);
    // The fork wins a dot, but Red chooses which: the dot at (4,2) can be saved.
    let mut c = cfg(2);
    c.target = b.index(4, 2);
    assert_eq!(solve(&b, 1, &c).status, Status::NotFound);
    // With Blue already at (3,2) and Red elsewhere, (4,2) falls at once.
    let mut b2 = b.clone();
    b2.play(b.index(3, 2).unwrap()).unwrap();
    b2.play(b.index(9, 5).unwrap()).unwrap();
    let mut c = cfg(1);
    c.target = b.index(4, 2);
    let s = solve(&b2, 1, &c);
    assert_eq!(s.status, Status::Forced);
    assert_eq!(first(&b2, &s), (4, 3));
}

#[test]
fn straight_runs_beside_a_point() {
    // Red wall o o o right of (1,1), and a vertical pair below it.
    let b = board(&[".....", "..ooo", ".o...", ".o...", "....."], 1);
    let r = straight_runs(&b, b.index(1, 1).unwrap(), 2);
    assert_eq!(r.along, [0, 3, 2, 0]); // east: 3 in a row, south: 2 in a column
    assert_eq!(r.across, [0, 1, 1, 0]);
    assert_eq!(r.group, 5);
}

/// Exhaustive search: can `a` win `gain` net within `d` own moves, trying
/// every legal move for both sides?
fn brute(b: &Board, a: Player, root: i32, d: usize) -> bool {
    if d == 0 || b.over {
        return false;
    }
    for m in 0..b.len() {
        if !b.is_legal(m) {
            continue;
        }
        let mut b1 = b.clone();
        b1.play(m).unwrap();
        if net(&b1, a) - root >= 1 {
            return true;
        }
        if d == 1 || b1.over {
            continue;
        }
        if b1.turn == a {
            if brute(&b1, a, root, d - 1) {
                return true;
            }
            continue;
        }
        let mut all = true;
        for r in 0..b1.len() {
            if !b1.is_legal(r) {
                continue;
            }
            let mut b2 = b1.clone();
            b2.play(r).unwrap();
            if net(&b2, a) - root >= 1 {
                continue;
            }
            if !brute(&b2, a, root, d - 1) {
                all = false;
                break;
            }
        }
        if all {
            return true;
        }
    }
    false
}

#[test]
fn forced_answers_hold_against_every_defence() {
    // Random crowded 6x6 positions: whenever the solver says "forced" within
    // two moves, exhaustive search must agree; count what it misses.
    let mut rng = Rng::new(42);
    let (mut forced, mut agreed, mut brute_only, mut tested) = (0, 0, 0, 0);
    for _ in 0..3000 {
        let mut b = Board::new(6, 6, false);
        let n = 8 + rng.below(14);
        for _ in 0..n {
            let free: Vec<usize> = (0..b.len()).filter(|&i| b.is_free(i)).collect();
            if free.is_empty() || b.over {
                break;
            }
            b.play(free[rng.below(free.len())]).unwrap();
        }
        if b.over {
            continue;
        }
        // Only positions with no capture at once for either side.
        let mut bb = b.clone();
        if !capture_points(&mut bb, 1).is_empty() || !capture_points(&mut bb, 2).is_empty() {
            continue;
        }
        tested += 1;
        let a = b.turn;
        let s = solve(&b, a, &cfg(2));
        let truth = brute(&b, a, net(&b, a), 2);
        if s.status == Status::Forced {
            forced += 1;
            assert!(
                truth,
                "solver claims a forced capture the exhaustive search refutes:\n{}{:?}",
                b.picture(),
                s
            );
            agreed += 1;
        } else if truth {
            brute_only += 1;
        }
        let _ = other(a);
    }
    eprintln!(
        "{} positions: solver forced {} (all confirmed), exhaustive only {}",
        tested, forced, brute_only
    );
    assert!(forced > 0 && agreed == forced);
}

#[test]
#[ignore] // slow: cargo test --release --test tactics -- --ignored --nocapture
fn forced_in_three_against_every_defence() {
    let mut rng = Rng::new(7);
    let (mut forced, mut brute_only, mut tested) = (0, 0, 0);
    for _ in 0..4000 {
        let mut b = Board::new(6, 6, false);
        let n = 18 + rng.below(8);
        for _ in 0..n {
            let free: Vec<usize> = (0..b.len()).filter(|&i| b.is_free(i)).collect();
            if free.is_empty() || b.over {
                break;
            }
            b.play(free[rng.below(free.len())]).unwrap();
        }
        let free = (0..b.len()).filter(|&i| b.is_free(i)).count();
        if b.over || free > 14 {
            continue;
        }
        let a = b.turn;
        // Not already won in two.
        if solve(&b, a, &cfg(2)).status == Status::Forced || brute(&b, a, net(&b, a), 2) {
            continue;
        }
        tested += 1;
        let s = solve(&b, a, &cfg(3));
        let truth = brute(&b, a, net(&b, a), 3);
        if s.status == Status::Forced {
            forced += 1;
            assert!(
                truth,
                "solver claims a forced capture the exhaustive search refutes:\n{}{:?}",
                b.picture(),
                s
            );
        } else if truth {
            brute_only += 1;
        }
    }
    eprintln!("{} positions not won in two: solver forced in three {} (all confirmed), exhaustive only {}", tested, forced, brute_only);
}
