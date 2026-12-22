// The engine plays on every board size the app offers (apps/web/src/board-size.ts:
// 5 to 60 points each way), with both starts, from the corners to the middle.
use faritany_engine::protocol::Engine;

fn ok(e: &mut Engine, line: &str) -> String {
    let r = e.handle(line).expect("a reply");
    assert!(r.ok, "{line}: {}", r.text);
    r.text
}

#[test]
fn plays_on_every_offered_shape() {
    for (w, h) in [(5, 5), (60, 60), (5, 60), (60, 5), (39, 39), (7, 41), (41, 7)] {
        for cross in [0, 1] {
            let mut e = Engine::new();
            ok(&mut e, &format!("newgame {w} {h} 0 {cross}"));
            ok(&mut e, "set level 4");
            ok(&mut e, "set playouts 150");
            // The four corners first (the far corner tests the last point index).
            for (x, y) in [(0, 0), (w - 1, h - 1), (w - 1, 0), (0, h - 1)] {
                ok(&mut e, &format!("play {x} {y}"));
            }
            for _ in 0..12 {
                let r = e.handle("genmove").expect("a reply");
                if !r.ok {
                    assert_eq!(r.text, "game over", "{w}x{h}");
                    break;
                }
                let xy: Vec<usize> = r.text.split_whitespace().map(|s| s.parse().unwrap()).collect();
                assert!(xy[0] < w && xy[1] < h, "{w}x{h}: move {} off the board", r.text);
            }
        }
    }
}

#[test]
fn refuses_sizes_outside_the_engine_range() {
    let mut e = Engine::new();
    for bad in ["newgame 2 10", "newgame 10 100", "newgame 0 0"] {
        assert!(!e.handle(bad).unwrap().ok, "{bad}");
    }
    ok(&mut e, "newgame 99 3");
}
