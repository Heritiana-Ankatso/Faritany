//! The policy half of the network trained by `engine/nn/train.py`, run on the
//! processor with no dependencies: which points deserve the search's attention.
//! Weights come from `engine/nn/export.py` (batch normalisation already folded
//! into the convolutions).
//!
//! File: "FNN1", channels, blocks (u32 each), then for the stem, the two
//! convolutions of every block and the policy head: weights
//! [out][in][side][side] and biases [out], all little-endian f32.

use crate::board::{other, Board};

const PLANES: usize = 7;

#[derive(Debug)]
struct Conv {
    inputs: usize,
    outputs: usize,
    side: usize,
    weights: Vec<f32>,
    bias: Vec<f32>,
}

#[derive(Debug)]
pub struct Net {
    stem: Conv,
    blocks: Vec<(Conv, Conv)>,
    policy: Conv,
}

/// Planes of `h + 2` rows of `w + 2` points: a border of zeros saves every
/// bounds test.
struct Planes {
    data: Vec<f32>,
    size: usize,
}

impl Conv {
    fn read(bytes: &mut &[u8], inputs: usize, outputs: usize, side: usize) -> Result<Conv, String> {
        let mut floats = |n: usize| -> Result<Vec<f32>, String> {
            if bytes.len() < 4 * n {
                return Err("network file too short".into());
            }
            let (head, tail) = bytes.split_at(4 * n);
            *bytes = tail;
            Ok(head
                .chunks_exact(4)
                .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                .collect())
        };
        let weights = floats(outputs * inputs * side * side)?;
        let bias = floats(outputs)?;
        Ok(Conv { inputs, outputs, side, weights, bias })
    }

    fn apply(&self, x: &Planes, w: usize, h: usize) -> Planes {
        let stride = w + 2;
        let size = x.size;
        let mut out = vec![0.0f32; self.outputs * size];
        let reach = self.side / 2;
        for o in 0..self.outputs {
            let target = &mut out[o * size..(o + 1) * size];
            for y in 1..=h {
                target[y * stride + 1..y * stride + 1 + w].fill(self.bias[o]);
            }
            for i in 0..self.inputs {
                let source = &x.data[i * size..(i + 1) * size];
                for ky in 0..self.side {
                    for kx in 0..self.side {
                        let k = self.weights[((o * self.inputs + i) * self.side + ky) * self.side + kx];
                        for y in 1..=h {
                            let from = (y + ky - reach) * stride + 1 + kx - reach;
                            let row = &mut target[y * stride + 1..y * stride + 1 + w];
                            for (t, s) in row.iter_mut().zip(&source[from..from + w]) {
                                *t += k * s;
                            }
                        }
                    }
                }
            }
        }
        Planes { data: out, size }
    }
}

impl Net {
    pub fn parse(mut bytes: &[u8]) -> Result<Net, String> {
        let word = |b: &[u8], k: usize| u32::from_le_bytes([b[k], b[k + 1], b[k + 2], b[k + 3]]) as usize;
        if bytes.len() < 12 || &bytes[..4] != b"FNN1" {
            return Err("not a network file".into());
        }
        let (c, n) = (word(bytes, 4), word(bytes, 8));
        if !(1..=256).contains(&c) || n > 40 {
            return Err("network size out of range".into());
        }
        bytes = &bytes[12..];
        let b = &mut bytes;
        let stem = Conv::read(b, PLANES, c, 3)?;
        let blocks = (0..n)
            .map(|_| Ok((Conv::read(b, c, c, 3)?, Conv::read(b, c, c, 3)?)))
            .collect::<Result<Vec<_>, String>>()?;
        let policy = Conv::read(b, c, 1, 1)?;
        if !b.is_empty() {
            return Err("network file too long".into());
        }
        Ok(Net { stem, blocks, policy })
    }

    /// For the player to move: a probability for every point (0 where no dot
    /// may be played).
    pub fn policy(&self, board: &Board) -> Vec<f32> {
        let (w, h) = (board.w, board.h);
        let stride = w + 2;
        let size = stride * (h + 2);
        let mut x = Planes { data: vec![0.0; PLANES * size], size };
        let (me, them) = (board.turn, other(board.turn));
        for i in 0..board.len() {
            let (c, r) = (i % w, i / w);
            let at = (r + 1) * stride + c + 1;
            let (d, t) = (board.dots[i], board.territory[i]);
            let planes = [
                d == me && t == 0,
                d == them && t == 0,
                t == me,
                t == them,
                d == 0 && t == 0,
                r == 0 || c == 0 || r == h - 1 || c == w - 1,
                board.last[0] == i,
            ];
            for (p, &on) in planes.iter().enumerate() {
                if on {
                    x.data[p * size + at] = 1.0;
                }
            }
        }
        let relu = |p: &mut Planes| p.data.iter_mut().for_each(|v| *v = v.max(0.0));
        let mut y = self.stem.apply(&x, w, h);
        relu(&mut y);
        for (a, b) in &self.blocks {
            let mut m = a.apply(&y, w, h);
            relu(&mut m);
            let mut s = b.apply(&m, w, h);
            for (s, y) in s.data.iter_mut().zip(&y.data) {
                *s += y;
            }
            relu(&mut s);
            y = s;
        }
        let logits = self.policy.apply(&y, w, h);
        let at = |i: usize| (i / w + 1) * stride + i % w + 1;
        let best = (0..board.len())
            .filter(|&i| board.is_free(i))
            .map(|i| logits.data[at(i)])
            .fold(f32::NEG_INFINITY, f32::max);
        let mut p: Vec<f32> = (0..board.len())
            .map(|i| if board.is_free(i) { (logits.data[at(i)] - best).exp() } else { 0.0 })
            .collect();
        let total: f32 = p.iter().sum();
        if total > 0.0 {
            p.iter_mut().for_each(|v| *v /= total);
        }
        p
    }
}
