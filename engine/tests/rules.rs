// The cases of packages/rules/test/rules.test.ts, on the Rust board.
use faritany_engine::board::Board;

/// '.' empty, 'x' player 1, 'o' player 2. Dots are set directly.
fn board(rows: &[&str], turn: u8, again: bool) -> Board {
    let mut b = Board::new(rows[0].len(), rows.len(), again);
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

fn mv(b: &mut Board, x: usize, y: usize) {
    let i = b.index(x, y).unwrap();
    b.play(i).unwrap();
}

#[test]
fn diamond_captures() {
    let mut b = board(&[".....", "..x..", ".xo..", "..x..", "....."], 1, false);
    mv(&mut b, 3, 2);
    assert_eq!(b.score[1], 1);
    assert_eq!(b.turn, 2);
}

#[test]
fn edge_is_not_a_wall() {
    let mut b = board(&["ox...", ".....", "....."], 1, false);
    mv(&mut b, 0, 1);
    assert_eq!(b.score[1], 0);
}

#[test]
fn closed_points_are_not_free() {
    let mut b = board(&["......", "..xx..", ".xo...", "..xx..", "......"], 1, false);
    mv(&mut b, 4, 2);
    assert_eq!(b.score[1], 1);
    let i = b.index(3, 2).unwrap();
    assert!(!b.is_free(i));
    assert!(b.play(i).is_err());
}

#[test]
fn two_areas_one_dot() {
    let mut b = board(&[".......", "..x.x..", ".xo.ox.", "..x.x..", "......."], 1, false);
    mv(&mut b, 3, 2);
    assert_eq!(b.score[1], 2);
}

#[test]
fn traps() {
    let lp = [".....", "..x..", ".x.x.", "..x..", "....."];
    let mut b = board(&lp, 1, false);
    mv(&mut b, 0, 0);
    assert!(b.is_free(b.index(2, 2).unwrap()));
    for again in [false, true] {
        let mut b = board(&lp, 2, again);
        mv(&mut b, 2, 2);
        assert_eq!(b.score[1], 1);
        assert_eq!(b.turn, 1);
    }
    let mut b = board(&["......", "..xo..", ".x.xo.", "..xo..", "......"], 2, false);
    mv(&mut b, 2, 2);
    assert_eq!(b.score[2], 1);
    assert_eq!(b.score[1], 0);
}

#[test]
fn turns_and_end() {
    let nearly = [".....", "..x..", ".xo..", "..x..", "....."];
    let mut b = board(&nearly, 1, false);
    mv(&mut b, 3, 2);
    assert_eq!(b.turn, 2);
    let mut b = board(&nearly, 1, true);
    mv(&mut b, 3, 2);
    assert_eq!(b.turn, 1);
    let mut b = Board::new(3, 3, false);
    for i in 0..9 {
        b.play(i).unwrap();
    }
    assert!(b.over);
}

#[test]
fn recapture_frees() {
    let mut b = board(&[".......", "...x...", "..xox..", ".xo.ox.", "..xox..", ".......", "......."], 2, false);
    // x at (3,3) is held by the o diamond.
    let c = b.index(3, 3).unwrap();
    b.dots[c] = 1;
    b.territory[c] = 2;
    b.score[2] = 1;
    mv(&mut b, 0, 0);
    mv(&mut b, 3, 5);
    assert_eq!(b.score[1], 4);
    assert_eq!(b.score[2], 0);
}
