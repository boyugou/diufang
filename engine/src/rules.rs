//! A rule set is plain data. Every regional variant runs through the same code.

pub type BB = u64;
pub const MAX_POINTS: usize = 64;
pub const RULE_BYTES: usize = 40;

/// What happens to a stone captured while stones are still being placed.
pub const PLACE_NONE: u8 = 0; // squares made while placing earn nothing
pub const PLACE_REMOVE: u8 = 1; // lifted at once, the point can be used again
pub const PLACE_MARK: u8 = 2; // marked dead, lifted when placing ends
pub const PLACE_COUNT: u8 = 3; // only tallied, paid out when the board is full

pub const PRESS_NEVER: u8 = 0;
pub const PRESS_IF_NONE: u8 = 1;
pub const PRESS_ALWAYS: u8 = 2;

pub const PROTECT_SOFT: u8 = 0; // formed stones are safe while loose ones remain
pub const PROTECT_HARD: u8 = 1; // formed stones are always safe
pub const PROTECT_NONE: u8 = 2;

pub const STUCK_LOSES: u8 = 0;
pub const STUCK_YIELD: u8 = 1; // the other side must lift one of its own stones
pub const STUCK_PRESS: u8 = 2; // each side takes another stone of the other's, the blocked one first

pub const QUIET_DRAW: u8 = 0;
pub const QUIET_LEFT: u8 = 1; // more stones left wins
pub const QUIET_TAKEN: u8 = 2; // more stones taken wins, so an extra one from the start counts for nothing

pub const REPEAT_FREE: u8 = 0;
pub const REPEAT_SAME_SHAPE: u8 = 1; // the same shape cannot capture twice running
pub const REPEAT_SAME_STONE: u8 = 2; // the same stone cannot capture twice running

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[cfg_attr(not(target_arch = "wasm32"), derive(serde::Deserialize))]
#[cfg_attr(not(target_arch = "wasm32"), serde(rename_all = "camelCase"))]
pub struct Rule {
    pub cols: u8,
    pub rows: u8,
    pub hand: [u8; 2],
    pub center_first: u8,
    pub no_corners: u8,
    pub place_mode: u8,
    pub press: u8,
    pub press_bonus: u8,
    /// 0 first player, 1 second player, 2 whoever formed first
    pub press_first: u8,
    /// 0 first player, 1 second player, 2 whoever pressed first
    pub move_first: u8,
    pub slide: u8,
    pub palace: u8,
    pub square: u8,
    pub line_edge: u8,
    pub line_inner: u8,
    /// gain for an edge-to-edge diagonal of length 3, 4, 5, 6, 7, 8
    pub diag: [u8; 6],
    pub tiger_big: u8,
    pub tiger_small: u8,
    pub protect: u8,
    pub lose_below: u8,
    pub stuck: u8,
    /// quiet moves per side before the game is called
    pub quiet: u8,
    pub quiet_result: u8,
    pub repeat: u8,
    pub surround: u8,
}

impl Rule {
    pub fn from_bytes(b: &[u8]) -> Rule {
        Rule {
            cols: b[0],
            rows: b[1],
            hand: [b[2], b[3]],
            center_first: b[4],
            no_corners: b[5],
            place_mode: b[6],
            press: b[7],
            press_bonus: b[8],
            press_first: b[9],
            move_first: b[10],
            slide: b[11],
            palace: b[12],
            square: b[13],
            line_edge: b[14],
            line_inner: b[15],
            diag: [b[16], b[17], b[18], b[19], b[20], b[21]],
            tiger_big: b[22],
            tiger_small: b[23],
            protect: b[24],
            lose_below: b[25],
            stuck: b[26],
            quiet: b[27],
            quiet_result: b[28],
            repeat: b[29],
            surround: b[30],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shape {
    Square = 0,
    Line = 1,
    Diag = 2,
    TigerBig = 3,
    TigerSmall = 4,
}

#[derive(Clone, Copy, Debug)]
pub struct Pattern {
    pub mask: BB,
    pub gain: u8,
    pub shape: Shape,
}

/// A rule set with its lookup tables built.
pub struct Game {
    pub rule: Rule,
    pub w: usize,
    pub h: usize,
    pub n: usize,
    pub all: BB,
    pub corners: BB,
    pub not_last_col: BB,
    pub patterns: Vec<Pattern>,
    /// patterns other than 2×2 squares
    pub long_patterns: Vec<Pattern>,
    pub at_start: [u16; MAX_POINTS + 1],
    pub at: Vec<u8>,
    pub nbr: [BB; MAX_POINTS],
    pub orth: [BB; MAX_POINTS],
    /// rays[p][d] lists the points seen from p in direction d, nearest first
    pub rays: Vec<[Vec<u8>; 4]>,
    pub feats: crate::eval::Features,
}

#[inline(always)]
pub fn bit(p: usize) -> BB {
    1 << p
}

impl Game {
    pub fn new(rule: Rule) -> Game {
        let (w, h) = (rule.cols as usize, rule.rows as usize);
        let n = w * h;
        assert!((3..=8).contains(&w) && (3..=8).contains(&h) && n <= MAX_POINTS);
        let all: BB = if n == 64 { !0 } else { (1 << n) - 1 };
        let id = |r: usize, c: usize| r * w + c;
        let mut patterns = Vec::new();
        if rule.square > 0 {
            for r in 0..h - 1 {
                for c in 0..w - 1 {
                    let mask = bit(id(r, c)) | bit(id(r, c + 1)) | bit(id(r + 1, c)) | bit(id(r + 1, c + 1));
                    patterns.push(Pattern { mask, gain: rule.square, shape: Shape::Square });
                }
            }
        }
        for r in 0..h {
            let gain = if r == 0 || r == h - 1 { rule.line_edge } else { rule.line_inner };
            if gain > 0 {
                patterns.push(Pattern { mask: (0..w).fold(0, |m, c| m | bit(id(r, c))), gain, shape: Shape::Line });
            }
        }
        for c in 0..w {
            let gain = if c == 0 || c == w - 1 { rule.line_edge } else { rule.line_inner };
            if gain > 0 {
                patterns.push(Pattern { mask: (0..h).fold(0, |m, r| m | bit(id(r, c))), gain, shape: Shape::Line });
            }
        }
        // Diagonals that run from one edge of the board to another.
        for dir in [1i32, -1] {
            for r in 0..h {
                for c in 0..w {
                    let start = r == 0 || if dir == 1 { c == 0 } else { c == w - 1 };
                    if !start {
                        continue;
                    }
                    let (mut rr, mut cc, mut mask, mut len) = (r as i32, c as i32, 0, 0);
                    while rr < h as i32 && cc >= 0 && cc < w as i32 {
                        mask |= bit(id(rr as usize, cc as usize));
                        len += 1;
                        rr += 1;
                        cc += dir;
                    }
                    if len >= 3 && rule.diag[len - 3] > 0 {
                        patterns.push(Pattern { mask, gain: rule.diag[len - 3], shape: Shape::Diag });
                    }
                }
            }
        }
        let corners = bit(id(0, 0)) | bit(id(0, w - 1)) | bit(id(h - 1, 0)) | bit(id(h - 1, w - 1));
        if w % 2 == 1 && h % 2 == 1 {
            let (cr, cc) = (h / 2, w / 2);
            let centre = bit(id(cr, cc));
            if rule.tiger_big > 0 {
                patterns.push(Pattern { mask: centre | corners, gain: rule.tiger_big, shape: Shape::TigerBig });
            }
            if rule.tiger_small > 0 {
                let mask = centre
                    | bit(id(cr - 1, cc - 1))
                    | bit(id(cr - 1, cc + 1))
                    | bit(id(cr + 1, cc - 1))
                    | bit(id(cr + 1, cc + 1));
                patterns.push(Pattern { mask, gain: rule.tiger_small, shape: Shape::TigerSmall });
            }
        }
        let long_patterns = patterns.iter().copied().filter(|p| p.shape != Shape::Square).collect();
        let mut at_start = [0u16; MAX_POINTS + 1];
        let mut at = Vec::new();
        for p in 0..MAX_POINTS {
            at_start[p] = at.len() as u16;
            if p < n {
                for (i, pat) in patterns.iter().enumerate() {
                    if pat.mask & bit(p) != 0 {
                        at.push(i as u8);
                    }
                }
            }
        }
        at_start[MAX_POINTS] = at.len() as u16;

        let mut nbr = [0; MAX_POINTS];
        let mut orth = [0; MAX_POINTS];
        let mut rays = Vec::new();
        for r in 0..h {
            for c in 0..w {
                let mut dirs: [Vec<u8>; 4] = Default::default();
                for (d, (dr, dc)) in [(0i32, 1i32), (0, -1), (1, 0), (-1, 0)].iter().enumerate() {
                    let (mut rr, mut cc) = (r as i32 + dr, c as i32 + dc);
                    while rr >= 0 && rr < h as i32 && cc >= 0 && cc < w as i32 {
                        dirs[d].push(id(rr as usize, cc as usize) as u8);
                        rr += dr;
                        cc += dc;
                    }
                    if let Some(&q) = dirs[d].first() {
                        nbr[id(r, c)] |= bit(q as usize);
                    }
                }
                orth[id(r, c)] = nbr[id(r, c)];
                rays.push(dirs);
            }
        }
        if rule.palace > 0 && w % 2 == 1 && h % 2 == 1 {
            // As in xiangqi: the centre joins the four corners of its 3×3 palace.
            let (cr, cc) = (h / 2, w / 2);
            for (r, c) in [(cr - 1, cc - 1), (cr - 1, cc + 1), (cr + 1, cc - 1), (cr + 1, cc + 1)] {
                nbr[id(cr, cc)] |= bit(id(r, c));
                nbr[id(r, c)] |= bit(id(cr, cc));
            }
        }
        let not_last_col = (0..n).filter(|p| p % w != w - 1).fold(0, |m, p| m | bit(p));
        let feats = crate::eval::Features::new(&rule, w, h);
        Game { rule, w, h, n, all, corners, not_last_col, patterns, long_patterns, at_start, at, nbr, orth, rays, feats }
    }

    #[inline(always)]
    pub fn patterns_at(&self, p: usize) -> &[u8] {
        &self.at[self.at_start[p] as usize..self.at_start[p + 1] as usize]
    }

    /// Captures earned if `own` were to occupy `p` (p may or may not be set in `own`).
    #[inline]
    pub fn gain_at(&self, own: BB, p: usize) -> u8 {
        let own = own | bit(p);
        let mut g = 0;
        for &i in self.patterns_at(p) {
            let pat = &self.patterns[i as usize];
            if own & pat.mask == pat.mask {
                g += pat.gain;
            }
        }
        g
    }

    /// Points where one more stone of `own` would complete a shape: those with `gain_at` > 0,
    /// found all at once.
    #[inline]
    pub fn ripe(&self, own: BB) -> BB {
        let mut out = 0;
        if self.rule.square > 0 {
            // Every square goes by its top left point; these say which of its corners we hold.
            let w = self.w;
            let tops = self.not_last_col & self.all >> w;
            let (a, b, c, d) = (own & tops, own >> 1 & tops, own >> w & tops, own >> (w + 1) & tops);
            out = b & c & d | (a & c & d) << 1 | (a & b & d) << w | (a & b & c) << (w + 1);
        }
        for pat in &self.long_patterns {
            let missing = pat.mask & !own;
            if missing & missing.wrapping_sub(1) == 0 {
                out |= missing;
            }
        }
        out & !own
    }

    /// Stones of `own` that stand in a completed shape.
    #[inline]
    pub fn formed(&self, own: BB) -> BB {
        let mut out = 0;
        if self.rule.square > 0 {
            let a = own & (own >> 1) & self.not_last_col;
            let b = a & (a >> self.w);
            let c = b | (b << 1);
            out = c | (c << self.w);
        }
        for pat in &self.long_patterns {
            if own & pat.mask == pat.mask {
                out |= pat.mask;
            }
        }
        out
    }

    /// Points reachable by the stone on `p`.
    #[inline]
    pub fn reach(&self, p: usize, empty: BB) -> BB {
        let mut m = self.nbr[p] & empty;
        if self.rule.slide == 0 {
            return m;
        }
        for ray in &self.rays[p] {
            for &q in ray {
                let b = bit(q as usize);
                if empty & b == 0 {
                    break;
                }
                m |= b;
            }
        }
        m
    }

    /// Occupied points from which a stone could move to the empty point `p`.
    #[inline]
    pub fn reach_from(&self, p: usize, empty: BB) -> BB {
        let mut m = self.nbr[p] & !empty;
        if self.rule.slide == 0 {
            return m;
        }
        for ray in &self.rays[p] {
            for &q in ray {
                let b = bit(q as usize);
                if empty & b == 0 {
                    m |= b;
                    break;
                }
            }
        }
        m
    }

    /// Any legal move at all? A stone can move if and only if a neighbour is empty.
    #[inline]
    pub fn can_move(&self, own: BB, empty: BB) -> bool {
        let mut e = empty;
        while e != 0 {
            let p = e.trailing_zeros() as usize;
            if self.nbr[p] & own != 0 {
                return true;
            }
            e &= e - 1;
        }
        false
    }
}
