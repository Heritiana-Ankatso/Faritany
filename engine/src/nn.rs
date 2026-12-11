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

    fn conv(c: &Conv, x: &[f32], w: usize, h: usize, relu: bool, add: Option<&[f32]>) -> Vec<f32> {
        let n = w * h;
        let mut out = vec![0f32; c.cout * n];
        for o in 0..c.cout {
            let ob = &mut out[o * n..(o + 1) * n];
            ob.iter_mut().for_each(|v| *v = c.b[o]);
            for i in 0..c.cin {
                let xi = &x[i * n..(i + 1) * n];
                if c.k == 1 {
                    let wt = c.w[o * c.cin + i];
                    for p in 0..n {
                        ob[p] += wt * xi[p];
                    }
                } else {
                    for dy in 0..3usize {
                        for dx in 0..3usize {
                            let wt = c.w[((o * c.cin + i) * 3 + dy) * 3 + dx];
                            if wt == 0.0 {
                                continue;
                            }
                            // out(y, x) += wt * in(y + dy - 1, x + dx - 1)
                            let y0 = if dy == 0 { 1 } else { 0 };
                            let y1 = if dy == 2 { h - 1 } else { h };
                            let x0 = if dx == 0 { 1 } else { 0 };
                            let x1 = if dx == 2 { w - 1 } else { w };
                            for y in y0..y1 {
                                let sy = y + dy - 1;
                                for xx in x0..x1 {
                                    ob[y * w + xx] += wt * xi[sy * w + xx + dx - 1];
                                }
                            }
                        }
                    }
                }
            }
            if let Some(a) = add {
                for p in 0..n {
                    ob[p] += a[o * n + p];
                }
            }
            if relu {
                ob.iter_mut().for_each(|v| *v = v.max(0.0));
            }
        }
        out
    }

    /// (logit per point, value in -1..1 for the player to move).
    pub fn eval(&self, b: &Board) -> (Vec<f32>, f32) {
        let (w, h) = (b.w, b.h);
        let x = Net::planes(b);
        let mut a = Net::conv(&self.cin, &x, w, h, true, None);
        for (c1, c2) in &self.blocks {
            let y = Net::conv(c1, &a, w, h, true, None);
            a = Net::conv(c2, &y, w, h, true, Some(&a));
        }
        let pol = Net::conv(&self.pol, &a, w, h, false, None);
        let v = Net::conv(&self.vc, &a, w, h, true, None);
        let n = w * h;
        let vch = self.vc.cout;
        let mut feat = vec![0f32; 2 * vch];
        for c in 0..vch {
            let s = &v[c * n..(c + 1) * n];
            feat[c] = s.iter().sum::<f32>() / n as f32;
            feat[vch + c] = s.iter().cloned().fold(f32::MIN, f32::max);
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
