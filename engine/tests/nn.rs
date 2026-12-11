//! The Rust inference gives what PyTorch gave (fixture from nn/make_fixture.py).
use faritany_engine::board::Board;
use faritany_engine::nn::Net;

fn field(j: &str, k: &str) -> String {
    let i = j.find(&format!("\"{k}\": ")).unwrap() + k.len() + 4;
    let rest = &j[i..];
    let end = rest.find(|c| c == ',' || c == '}').unwrap();
    rest[..end].trim().trim_matches('"').to_string()
}

#[test]
fn matches_pytorch() {
    let net = Net::from_bytes(include_bytes!("fixtures/net.bin")).unwrap();
    let j = include_str!("fixtures/net.json");
    let (w, h): (usize, usize) = (field(j, "w").parse().unwrap(), field(j, "h").parse().unwrap());
    let mut b = Board::new(w, h, false);
    for (i, c) in field(j, "dots").bytes().enumerate() {
        b.dots[i] = c - b'0';
    }
    for (i, c) in field(j, "terr").bytes().enumerate() {
        b.territory[i] = c - b'0';
    }
    b.turn = field(j, "turn").parse().unwrap();
    b.last = [field(j, "last").parse().unwrap(), usize::MAX];
    let (pol, val) = net.eval(&b);
    let ps = j.find("\"policy\": [").unwrap() + 11;
    let pe = j[ps..].find(']').unwrap() + ps;
    let want: Vec<f32> = j[ps..pe].split(',').map(|s| s.trim().parse().unwrap()).collect();
    assert_eq!(pol.len(), want.len());
    for (a, e) in pol.iter().zip(&want) {
        assert!((a - e).abs() < 1e-4, "policy {a} vs {e}");
    }
    let wv: f32 = field(j, "value").parse().unwrap();
    assert!((val - wv).abs() < 1e-4, "value {val} vs {wv}");
}
