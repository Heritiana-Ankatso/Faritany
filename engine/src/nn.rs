//! Policy/value net inference (no dependencies, runs in the WebAssembly build).
//! The file format and the planes are those of `nn/train_net.py`.

use crate::board::Board;

pub const PLANES: usize = 7;

pub struct Conv {
    cin: usize,
    cout: usize,
    k: usize, // 3 or 1
    w: Vec<f32>,
    b: Vec<f32>,
}

pub struct Net {
    pub filters: usize,
    cin: Conv,
    blocks: Vec<(Conv, Conv)>,
    pol: Conv,
    vc: Conv,
    fc1: (Vec<f32>, Vec<f32>, usize, usize),
    fc2: (Vec<f32>, f32),
}

struct Reader<'a> {
    d: &'a [u8],
    at: usize,
}
impl<'a> Reader<'a> {
    fn u32(&mut self) -> Result<usize, String> {
        let s = self.d.get(self.at..self.at + 4).ok_or("short file")?;
        self.at += 4;
        Ok(u32::from_le_bytes(s.try_into().unwrap()) as usize)
    }
    fn f32s(&mut self, n: usize) -> Result<Vec<f32>, String> {
        let s = self.d.get(self.at..self.at + 4 * n).ok_or("short file")?;
        self.at += 4 * n;
        Ok(s.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect())
    }
    fn conv(&mut self, cin: usize, cout: usize, k: usize) -> Result<Conv, String> {
        Ok(Conv { cin, cout, k, w: self.f32s(cout * cin * k * k)?, b: self.f32s(cout)? })
    }
}

impl Net {
    pub fn from_bytes(d: &[u8]) -> Result<Net, String> {
        if d.len() < 24 || &d[..4] != b"FNN1" {
            return Err("not a net file".into());
        }
        let mut r = Reader { d, at: 4 };
        let (planes, f, nb, vch, vhid) = (r.u32()?, r.u32()?, r.u32()?, r.u32()?, r.u32()?);
        if planes != PLANES {
            return Err("wrong number of planes".into());
        }
        let cin = r.conv(planes, f, 3)?;
        let mut blocks = Vec::new();
        for _ in 0..nb {
            blocks.push((r.conv(f, f, 3)?, r.conv(f, f, 3)?));
        }
        let pol = r.conv(f, 1, 1)?;
        let vc = r.conv(f, vch, 1)?;
        let fc1 = (r.f32s(vhid * 2 * vch)?, r.f32s(vhid)?, 2 * vch, vhid);
        let w2 = r.f32s(vhid)?;
        let b2 = r.f32s(1)?[0];
        Ok(Net { filters: f, cin, blocks, pol, vc, fc1, fc2: (w2, b2) })
    }

    /// Input planes for the player to move.
    pub fn planes(b: &Board) -> Vec<f32> {
        let n = b.len();
        let me = b.turn;
        let foe = 3 - me;
        let mut x = vec![0f32; PLANES * n];
        for i in 0..n {
            let (d, t) = (b.dots[i], b.territory[i]);
            if t == 0 {
                if d == me {
                    x[i] = 1.0;
                } else if d == foe {
                    x[n + i] = 1.0;
                } else {
                    x[2 * n + i] = 1.0;
                }
            }
            if t == me {
                x[3 * n + i] = 1.0;
            } else if t == foe {
                x[4 * n + i] = 1.0;
            }
            x[6 * n + i] = 1.0;
        }
        if b.last[0] != usize::MAX {
            x[5 * n + b.last[0]] = 1.0;
        }
        x
    }

    /// Convolution on zero-padded planes: each plane is (h + 2) rows of (w + 2), the border
    /// zero. One long loop per weight over the whole plane (the junk it writes on the
    /// border is zeroed again), which the compiler turns into vector code.
    fn conv(c: &Conv, x: &[f32], w: usize, h: usize, relu: bool, add: Option<&[f32]>) -> Vec<f32> {
        let pw = w + 2;
        let n = pw * (h + 2);
        let mut out = vec![0f32; c.cout * n];
        let (lo, hi) = (pw + 1, h * pw + w + 1); // first and last interior cell (exclusive end)
        for o in 0..c.cout {
            let ob = &mut out[o * n..(o + 1) * n];
            ob[lo..hi].iter_mut().for_each(|v| *v = c.b[o]);
            for i in 0..c.cin {
                let xi = &x[i * n..(i + 1) * n];
                if c.k == 1 {
                    let wt = c.w[o * c.cin + i];
                    if wt != 0.0 {
                        for (d, s) in ob[lo..hi].iter_mut().zip(&xi[lo..hi]) {
                            *d += wt * s;
                        }
                    }
                } else {
                    for dy in 0..3usize {
                        for dx in 0..3usize {
                            let wt = c.w[((o * c.cin + i) * 3 + dy) * 3 + dx];
                            if wt == 0.0 {
                                continue;
                            }
                            let start = lo + dy * pw + dx - pw - 1;
                            for (d, s) in ob[lo..hi].iter_mut().zip(&xi[start..start + (hi - lo)]) {
                                *d += wt * s;
                            }
                        }
                    }
                }
            }
            if let Some(a) = add {
                for p in lo..hi {
                    ob[p] += a[o * n + p];
                }
            }
            // zero the border cells inside [lo, hi) and apply relu on the rest
            for y in 1..=h {
                let row = y * pw;
                ob[row] = 0.0;
                ob[row + w + 1] = 0.0;
                if relu {
                    for v in &mut ob[row + 1..row + w + 1] {
                        *v = v.max(0.0);
                    }
                }
            }
        }
        out
    }

    /// Input planes, padded.
    fn padded(x: &[f32], planes: usize, w: usize, h: usize) -> Vec<f32> {
        let (pw, n) = (w + 2, w * h);
        let mut out = vec![0f32; planes * pw * (h + 2)];
        for p in 0..planes {
            for y in 0..h {
                let src = &x[p * n + y * w..p * n + (y + 1) * w];
                let dst = p * pw * (h + 2) + (y + 1) * pw + 1;
                out[dst..dst + w].copy_from_slice(src);
            }
        }
        out
    }

    /// (logit per point, value in -1..1 for the player to move).
    pub fn eval(&self, b: &Board) -> (Vec<f32>, f32) {
        let (w, h) = (b.w, b.h);
        let x = Net::padded(&Net::planes(b), PLANES, w, h);
        let mut a = Net::conv(&self.cin, &x, w, h, true, None);
        for (c1, c2) in &self.blocks {
            let y = Net::conv(c1, &a, w, h, true, None);
            a = Net::conv(c2, &y, w, h, true, Some(&a));
        }
        let pol_p = Net::conv(&self.pol, &a, w, h, false, None);
        let v = Net::conv(&self.vc, &a, w, h, true, None);
        let (pw, n) = (w + 2, w * h);
        let pn = pw * (h + 2);
        let pol: Vec<f32> = (0..n).map(|i| pol_p[(i / w + 1) * pw + i % w + 1]).collect();
        let vch = self.vc.cout;
        let mut feat = vec![0f32; 2 * vch];
        for c in 0..vch {
            let (mut sum, mut mx) = (0f32, f32::MIN);
            for y in 0..h {
                for &t in &v[c * pn + (y + 1) * pw + 1..c * pn + (y + 1) * pw + 1 + w] {
                    sum += t;
                    mx = mx.max(t);
                }
            }
            feat[c] = sum / n as f32;
            feat[vch + c] = mx;
        }
        let (w1, b1, nin, nh) = &self.fc1;
        let mut hid = vec![0f32; *nh];
        for j in 0..*nh {
            let mut s = b1[j];
            for i in 0..*nin {
                s += w1[j * nin + i] * feat[i];
            }
            hid[j] = s.max(0.0);
        }
        let mut val = self.fc2.1;
        for j in 0..*nh {
            val += self.fc2.0[j] * hid[j];
        }
        (pol, val.tanh())
    }
}
