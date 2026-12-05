//! Faritany rules, as written in docs/rules.md and implemented by the TypeScript
//! core in packages/rules/src/index.ts. This file follows the TypeScript core
//! step by step; the comments say where it takes a shortcut and why the shortcut
//! gives the same result.
//!
//! Points are numbered `y * width + x`, as in the TypeScript core.

pub type Player = u8; // 1 = Blue, 2 = Red

#[inline]
pub fn other(p: Player) -> Player {
    3 - p
}

/// What a move did.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct MoveInfo {
    /// Enemy dots the mover captured with this move.
    pub taken: u32,
    /// The new dot fell into an enemy trap and was captured.
    pub trapped: bool,
}

#[derive(Clone)]
pub struct Board {
    pub w: usize,
    pub h: usize,
    pub capture_again: bool,
    /// Per point: 0 empty, else the colour of the dot there.
    pub dots: Vec<u8>,
    /// Per point: 0 free, else the player whose captured territory it lies in.
    pub territory: Vec<u8>,
    pub turn: Player,
    /// score[p]: enemy dots held by p (index 0 unused).
    pub score: [i32; 3],
    /// Points with no dot and no territory.
    pub free: usize,
    pub over: bool,
    pub move_count: usize,
    /// The last two points played, most recent first (`usize::MAX`: none).
    pub last: [usize; 2],
    /// Use the full-board capture scan of the TypeScript core instead of the
    /// local one. Slower; used to check the local scan.
    pub full_scan: bool,
    // Scratch space for floods.
    mark: Vec<u32>,
    stamp: u32,
    stack: Vec<u32>,
    area: Vec<u32>,
    // Scratch space for `fill_inside`, separate because a scan relies on `mark`.
    fill: Vec<u8>,
    fill_stack: Vec<u32>,
    // Floods give up (as if open) beyond this many points; only lowered by
    // `capture_preview_within`.
    flood_limit: usize,
}

const RING: [(i32, i32); 8] = [
    (0, -1),
    (1, -1),
    (1, 0),
    (1, 1),
    (0, 1),
    (-1, 1),
    (-1, 0),
    (-1, -1),
];

impl Board {
    pub fn new(w: usize, h: usize, capture_again: bool) -> Board {
        assert!(
            (3..=99).contains(&w) && (3..=99).contains(&h),
            "board sides must be from 3 to 99"
        );
        let n = w * h;
        Board {
            w,
            h,
            capture_again,
            dots: vec![0; n],
            territory: vec![0; n],
            turn: 1,
            score: [0; 3],
            free: n,
            over: false,
            move_count: 0,
            last: [usize::MAX; 2],
            full_scan: false,
            mark: vec![0; n],
            stamp: 0,
            stack: Vec::with_capacity(n),
            area: Vec::with_capacity(n),
            fill: vec![0; n],
            fill_stack: Vec::new(),
            flood_limit: usize::MAX,
        }
    }

    /// A board with the cross on the centre (TypeScript `start: 'cross'`).
    pub fn with_cross(w: usize, h: usize, capture_again: bool) -> Board {
        let mut b = Board::new(w, h, capture_again);
        let i = (h - 2) / 2 * w + (w - 2) / 2;
        for (j, p) in [(i, 1), (i + 1, 2), (i + w + 1, 1), (i + w, 2)] {
            b.dots[j] = p;
            b.free -= 1;
        }
        b
    }

    #[inline]
    pub fn len(&self) -> usize {
        self.w * self.h
    }

    #[inline]
    pub fn is_free(&self, i: usize) -> bool {
        self.dots[i] == 0 && self.territory[i] == 0
    }

    #[inline]
    pub fn is_legal(&self, i: usize) -> bool {
        !self.over && i < self.len() && self.is_free(i)
    }

    #[inline]
    fn is_wall(&self, p: Player, i: usize) -> bool {
        self.dots[i] == p && self.territory[i] == 0
    }

    #[inline]
    fn on_edge(&self, i: usize) -> bool {
        let x = i % self.w;
        let y = i / self.w;
        x == 0 || y == 0 || x == self.w - 1 || y == self.h - 1
    }

    pub fn winner(&self) -> Player {
        match self.score[1].cmp(&self.score[2]) {
            std::cmp::Ordering::Equal => 0,
            std::cmp::Ordering::Greater => 1,
            std::cmp::Ordering::Less => 2,
        }
    }

    fn next_stamp(&mut self) -> u32 {
        if self.stamp >= u32::MAX - 16 {
            // Rare reset; never happens inside one scan of fewer than 16 floods.
            self.mark.iter_mut().for_each(|m| *m = 0);
            self.stamp = 0;
        }
        self.stamp += 1;
        self.stamp
    }

    /// Flood from `start` over points that are not walls of `p`, in the four
    /// straight directions, with the current stamp. Returns true and leaves the
    /// points in `self.area` if the flood never reaches the edge (an enclosed
    /// area); returns false as soon as it reaches the edge, or a point marked
    /// by an earlier flood of the same scan (stamps from `base` on), since such
    /// a flood stopped at the edge (an enclosed area is never entered from outside).
    fn flood_enclosed(&mut self, p: Player, start: usize, base: u32) -> bool {
        let w = self.w;
        let st = self.stamp;
        self.area.clear();
        self.stack.clear();
        self.mark[start] = st;
        self.stack.push(start as u32);
        while let Some(k) = self.stack.pop() {
            let k = k as usize;
            if self.on_edge(k) || self.area.len() >= self.flood_limit {
                return false;
            }
            self.area.push(k as u32);
            // Not on the edge, so all four neighbours exist.
            for j in [k - 1, k + 1, k - w, k + w] {
                let m = self.mark[j];
                if m != st && !self.is_wall(p, j) {
                    if m >= base && m < st {
                        return false;
                    }
                    self.mark[j] = st;
                    self.stack.push(j as u32);
                }
            }
        }
        true
    }

    /// Grow the area in `self.area` to everything inside its outer wall
    /// (TypeScript `insideWall`).
    fn fill_inside(&mut self) {
        const IN: u8 = 1;
        const WALL: u8 = 2;
        const OUT: u8 = 4;
        let w = self.w;
        let (mut x0, mut x1, mut y0, mut y1) = (w, 0, self.h, 0);
        for &k in &self.area {
            let (x, y) = (k as usize % w, k as usize / w);
            x0 = x0.min(x);
            x1 = x1.max(x);
            y0 = y0.min(y);
            y1 = y1.max(y);
        }
        // An enclosed area never touches the edge, so the margin is on the board.
        let (x0, x1, y0, y1) = (x0 - 1, x1 + 1, y0 - 1, y1 + 1);
        for y in y0..=y1 {
            self.fill[y * w + x0..=y * w + x1].fill(0);
        }
        for &k in &self.area {
            self.fill[k as usize] = IN;
        }
        for &k in &self.area {
            let k = k as usize;
            for j in [k - 1, k + 1, k - w, k + w] {
                if self.fill[j] != IN {
                    self.fill[j] = WALL;
                }
            }
        }
        self.fill_stack.clear();
        for y in y0..=y1 {
            for x in x0..=x1 {
                let i = y * w + x;
                if (x == x0 || x == x1 || y == y0 || y == y1) && self.fill[i] != IN {
                    self.fill[i] |= OUT;
                    self.fill_stack.push(i as u32);
                }
            }
        }
        while let Some(a) = self.fill_stack.pop() {
            let a = a as usize;
            let (x, y) = (a % w, a / w);
            let steps = [
                (x > x0, a.wrapping_sub(1)),
                (x < x1, a + 1),
                (y > y0, a.wrapping_sub(w)),
                (y < y1, a + w),
            ];
            for (ok, b) in steps {
                if !ok || self.fill[b] & (IN | OUT) != 0 {
                    continue;
                }
                if self.fill[a] & WALL != 0 && self.fill[b] & WALL != 0 {
                    // Both grid squares beside this line touch the area?
                    let low = a.min(b);
                    let second = if a.abs_diff(b) == 1 {
                        low.checked_sub(w)
                    } else if low % w > 0 {
                        Some(low - 1)
                    } else {
                        None
                    };
                    let fill = &self.fill;
                    let touches = |t: usize| {
                        [t, t + 1, t + w, t + w + 1].iter().any(|&c| {
                            let (cx, cy) = (c % w, c / w);
                            cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && fill[c] == IN
                        })
                    };
                    // Squares off the board hold no point of the area.
                    if low % w + 1 < w
                        && low + w < fill.len()
                        && touches(low)
                        && second.is_some_and(touches)
                    {
                        continue;
                    }
                }
                self.fill[b] |= OUT;
                self.fill_stack.push(b as u32);
            }
        }
        self.area.clear();
        for y in y0..=y1 {
            for x in x0..=x1 {
                if self.fill[y * w + x] & OUT == 0 {
                    self.area.push((y * w + x) as u32);
                }
            }
        }
    }

    /// Capture the area in `self.area` for `p` if it holds an enemy dot not
    /// already in `p`'s territory (TypeScript `resolve`, one area).
    fn capture_area(&mut self, p: Player) -> u32 {
        let q = other(p);
        let mut fresh = 0;
        for &k in &self.area {
            let k = k as usize;
            if self.dots[k] == q && self.territory[k] != p {
                fresh += 1;
            }
        }
        if fresh == 0 {
            return 0; // empty loop: stays open, as a trap
        }
        self.fill_inside();
        let mut fresh = 0;
        for idx in 0..self.area.len() {
            let k = self.area[idx] as usize;
            let d = self.dots[k];
            let t = self.territory[k];
            if d == q && t != p {
                fresh += 1;
                self.score[p as usize] += 1;
            }
            if d == p && t == q {
                self.score[q as usize] -= 1; // freed: its captor no longer holds it
            }
            if d == 0 && t == 0 {
                self.free -= 1;
            }
            self.territory[k] = p;
        }
        fresh
    }

    /// Full scan, exactly as the TypeScript `resolve(g, p)`: every area of `p`
    /// that does not reach the edge.
    fn resolve_full(&mut self, p: Player) -> u32 {
        let n = self.len();
        let st = self.next_stamp();
        // Mark everything reachable from the edge.
        self.stack.clear();
        for i in 0..n {
            if self.on_edge(i) && self.mark[i] != st && !self.is_wall(p, i) {
                self.mark[i] = st;
                self.stack.push(i as u32);
            }
        }
        while let Some(k) = self.stack.pop() {
            let k = k as usize;
            for j in self.neighbours4(k) {
                if let Some(j) = j {
                    if self.mark[j] != st && !self.is_wall(p, j) {
                        self.mark[j] = st;
                        self.stack.push(j as u32);
                    }
                }
            }
        }
        let mut taken = 0;
        let base = st + 1;
        for i in 0..n {
            if (self.mark[i] < st || self.mark[i] == 0) && !self.is_wall(p, i) {
                let f = self.next_stamp();
                self.mark[i] = f;
                // False only for an area inside one just captured: its dots are
                // no longer walls, so the flood runs into marked points.
                if self.flood_enclosed(p, i, base) {
                    taken += self.capture_area(p);
                }
            }
        }
        taken
    }

    fn neighbours4(&self, k: usize) -> [Option<usize>; 4] {
        let x = k % self.w;
        let y = k / self.w;
        [
            if x > 0 { Some(k - 1) } else { None },
            if x + 1 < self.w { Some(k + 1) } else { None },
            if y > 0 { Some(k - self.w) } else { None },
            if y + 1 < self.h {
                Some(k + self.w)
            } else {
                None
            },
        ]
    }

    /// Ring of 8 points around `i`: Some(index) on the board, None off it.
    #[inline]
    fn ring(&self, i: usize) -> [Option<usize>; 8] {
        let x = (i % self.w) as i32;
        let y = (i / self.w) as i32;
        let mut out = [None; 8];
        for (k, (dx, dy)) in RING.iter().enumerate() {
            let nx = x + dx;
            let ny = y + dy;
            if nx >= 0 && ny >= 0 && (nx as usize) < self.w && (ny as usize) < self.h {
                out[k] = Some(ny as usize * self.w + nx as usize);
            }
        }
        out
    }

    /// The straight neighbours of `i` from which a flood must start to find every
    /// area that a wall dot of `p` at `i` could close. The ring of 8 points round
    /// `i` splits into runs of non-wall points; consecutive ring points touch in a
    /// straight direction, so the straight neighbours in one run are connected
    /// without passing through `i`. A dot at `i` can only cut the board if at
    /// least two runs touch `i` (hold a straight neighbour or lie off the board).
    /// Runs that lie partly off the board are outside. Returns up to 4 starts;
    /// an empty result means no area can be closed.
    pub fn closing_starts(&self, p: Player, i: usize) -> ([usize; 4], usize) {
        let ring = self.ring(i);
        let open = |k: usize| match ring[k] {
            None => true,
            Some(j) => !self.is_wall(p, j),
        };
        let mut starts = [0usize; 4];
        let mut count = 0;
        // Find a wall in the ring to start the walk from; no wall: nothing closes.
        let Some(first_wall) = (0..8).find(|&k| !open(k)) else {
            return (starts, 0);
        };
        let mut relevant = 0;
        let mut k = (first_wall + 1) % 8;
        let mut steps = 0;
        while steps < 7 {
            if open(k) {
                // A run starts at k.
                let mut has_off = false;
                let mut straight: Option<usize> = None;
                while steps < 7 && open(k) {
                    match ring[k] {
                        None => has_off = true,
                        Some(j) => {
                            if k % 2 == 0 && straight.is_none() {
                                straight = Some(j);
                            }
                        }
                    }
                    k = (k + 1) % 8;
                    steps += 1;
                }
                if has_off || straight.is_some() {
                    relevant += 1;
                    if !has_off {
                        if let Some(s) = straight {
                            starts[count] = s;
                            count += 1;
                        }
                    }
                }
            } else {
                k = (k + 1) % 8;
                steps += 1;
            }
        }
        if relevant < 2 {
            return (starts, 0);
        }
        (starts, count)
    }

    /// Local version of `resolve(g, p)` after `p` played at `i`: only areas
    /// touching `i` can have been closed by this move. Same result as the full
    /// scan as long as no older enclosed area of `p` holds a fresh enemy dot,
    /// which the rules never leave behind (checked by `full_scan` in tests).
    fn resolve_local(&mut self, p: Player, i: usize) -> u32 {
        let (starts, count) = self.closing_starts(p, i);
        if count == 0 {
            return 0;
        }
        let base = self.next_stamp();
        let mut taken = 0;
        for (k, &s) in starts[..count].iter().enumerate() {
            if self.mark[s] >= base {
                continue; // already reached by an earlier flood
            }
            let st = if k == 0 { base } else { self.next_stamp() };
            self.mark[s] = st;
            if self.flood_enclosed(p, s, base) {
                taken += self.capture_area(p);
            }
        }
        taken
    }

    /// How many enemy dots would a dot of `p` at free point `i` capture? Counts
    /// the enemy dots in the areas the dot would close (not dots nested deeper
    /// inside their outer wall), so it is above 0 exactly when the move captures.
    /// The board is left as it was.
    pub fn capture_preview(&mut self, i: usize, p: Player) -> u32 {
        if !self.is_free(i) {
            return 0;
        }
        let (starts, count) = self.closing_starts(p, i);
        if count == 0 {
            return 0;
        }
        let q = other(p);
        self.dots[i] = p;
        let base = self.next_stamp();
        let mut fresh = 0;
        for (k, &s) in starts[..count].iter().enumerate() {
            if self.mark[s] >= base {
                continue;
            }
            let st = if k == 0 { base } else { self.next_stamp() };
            self.mark[s] = st;
            if self.flood_enclosed(p, s, base) {
                for idx in 0..self.area.len() {
                    let a = self.area[idx] as usize;
                    if self.dots[a] == q && self.territory[a] != p {
                        fresh += 1;
                    }
                }
            }
        }
        self.dots[i] = 0;
        fresh
    }

    /// `capture_preview` that only sees areas of at most `limit` points: cheap,
    /// for random games; a larger capture is reported as none.
    pub fn capture_preview_within(&mut self, i: usize, p: Player, limit: usize) -> u32 {
        self.flood_limit = limit;
        let r = self.capture_preview(i, p);
        self.flood_limit = usize::MAX;
        r
    }

    /// Is point `i` inside an area enclosed by `enemy`'s walls (a trap for the
    /// other colour)? The board is left as it was.
    pub fn in_trap_of(&mut self, enemy: Player, i: usize) -> bool {
        self.enclosed_by(enemy, i)
    }

    /// Is free point `i` (or the dot just put there) inside an area enclosed by
    /// `p`'s walls? Leaves the area in `self.area` when it is.
    fn enclosed_by(&mut self, p: Player, i: usize) -> bool {
        // Quick exit: a straight run of non-walls from i to the edge.
        let x = i % self.w;
        let y = i / self.w;
        let w = self.w;
        if (0..x).all(|xx| !self.is_wall(p, y * w + xx))
            || (x + 1..self.w).all(|xx| !self.is_wall(p, y * w + xx))
            || (0..y).all(|yy| !self.is_wall(p, yy * w + x))
            || (y + 1..self.h).all(|yy| !self.is_wall(p, yy * w + x))
        {
            return false;
        }
        let st = self.next_stamp();
        self.mark[i] = st;
        self.flood_enclosed(p, i, st)
    }

    /// Would a dot of the player to move at free point `i` fall into an enemy
    /// trap, ignoring any capture the move itself makes? Cheap pre-check.
    pub fn in_enemy_enclosure(&mut self, i: usize) -> bool {
        let them = other(self.turn);
        self.enclosed_by(them, i)
    }

    /// Play a dot at `i` for the player to move (TypeScript `play`).
    pub fn play(&mut self, i: usize) -> Result<MoveInfo, String> {
        if !self.is_legal(i) {
            return Err(format!("illegal move: {}", i));
        }
        let me = self.turn;
        let them = other(me);
        self.dots[i] = me;
        self.free -= 1;
        self.move_count += 1;
        self.last = [i, self.last[0]];

        // The mover captures first. The new dot is a wall of the mover, so it is
        // never in the mover's own new territory; then it may have fallen into
        // an enemy trap.
        let taken = if self.full_scan {
            self.resolve_full(me)
        } else {
            self.resolve_local(me, i)
        };
        let mut trapped = false;
        if self.territory[i] == 0 && self.enclosed_by(them, i) {
            let got = self.capture_area(them);
            trapped = got > 0;
        }

        if !(self.capture_again && taken > 0) {
            self.turn = them;
        }
        if self.free == 0 {
            self.over = true;
        }
        Ok(MoveInfo { taken, trapped })
    }

    /// Set up a position: put a dot of `p` on free point `i` without resolving
    /// captures or changing the turn. For positions with no capture pending.
    pub fn put(&mut self, i: usize, p: Player) -> Result<(), String> {
        if i >= self.len() || !self.is_free(i) || !(p == 1 || p == 2) {
            return Err(format!("cannot put a dot at {}", i));
        }
        self.dots[i] = p;
        self.free -= 1;
        self.last = [i, self.last[0]];
        Ok(())
    }

    /// Would the player to move capture something by playing at `i`?
    /// Cheap filter first, then a trial move on a copy.
    pub fn captures_at(&self, i: usize, p: Player) -> u32 {
        if !self.is_legal(i) {
            return 0;
        }
        let (_, count) = self.closing_starts(p, i);
        if count == 0 {
            return 0;
        }
        let mut b = self.clone();
        b.turn = p;
        b.capture_again = false;
        match b.play(i) {
            Ok(info) => info.taken,
            Err(_) => 0,
        }
    }

    pub fn xy(&self, i: usize) -> (usize, usize) {
        (i % self.w, i / self.w)
    }

    pub fn index(&self, x: usize, y: usize) -> Option<usize> {
        if x < self.w && y < self.h {
            Some(y * self.w + x)
        } else {
            None
        }
    }

    /// Text picture: x/o live dots, X/O dots in territory, + and * closed empty
    /// points of player 1 and 2, '.' free.
    pub fn picture(&self) -> String {
        let mut s = String::new();
        for y in 0..self.h {
            for x in 0..self.w {
                let i = y * self.w + x;
                let c = match (self.dots[i], self.territory[i]) {
                    (0, 0) => '.',
                    (0, 1) => '+',
                    (0, _) => '*',
                    (1, 0) => 'x',
                    (2, 0) => 'o',
                    (1, _) => 'X',
                    (_, _) => 'O',
                };
                s.push(c);
            }
            s.push('\n');
        }
        s
    }

    /// Compact state for cross-checking with the TypeScript core: one digit per
    /// point, dots * 3 + territory.
    pub fn state_string(&self) -> String {
        let mut s = String::with_capacity(self.len() + 32);
        for i in 0..self.len() {
            s.push((b'0' + self.dots[i] * 3 + self.territory[i]) as char);
        }
        s.push_str(&format!(
            " {} {} {} {}",
            self.turn, self.score[1], self.score[2], self.over as u8
        ));
        s
    }
}
