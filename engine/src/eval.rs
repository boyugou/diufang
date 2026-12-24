//! Learned evaluation: an n-tuple network.
//!
//! The board is read through overlapping windows: every 3×3 block, whole lines and
//! diagonals where they score, and while dead markers lie on the board, 2×3 blocks that
//! see them. Each window's contents index a table of trained weights; windows that are
//! mirror images share a table. The sum, plus a term for the stone counts, is the
//! log-odds that the side to move wins. Indices are updated incrementally as stones change.
//!
//! One network serves all large boards: there the windows are 3×3 and 2×2 blocks, and
//! those that lie equally far from the edges share a table, as `place` says.

use super::pos::{Phase, Pos, Watch};
use super::rules::*;
use super::{Act, WindowId, LARGE, MAX_POINTS, MAX_WINDOWS};
use crate::set::Set;

pub const STAGES: usize = 8;
/// log-odds of 1.0 in evaluation units
pub const SCALE: f32 = 256.0;
pub const COUNTS: usize = 33;
/// Stone counts have one table while placing and five while moving, because a lead means
/// something else once the quiet moves are running out.
const GROUPS: usize = 6;
pub const MATERIAL: usize = GROUPS * COUNTS * COUNTS;

pub struct Features {
    /// windows in use while placing, and once placing has ended
    pub n: [usize; 2],
    /// table offset of each window inside a stage
    pub offset: [u32; MAX_WINDOWS],
    /// entries per stage
    pub len: usize,
    tables: Vec<Table>,
    /// For every point the start, middle and end in `links` of the windows that contain it.
    /// Those from the middle on tell dead markers from empty points.
    cell: [[u16; 3]; MAX_POINTS],
    /// (window, multiplier)
    links: Vec<(WindowId, u16)>,
    total: usize,
    n_points: usize,
    /// how many windows cannot tell dead markers from empty points; the others come after them
    plain: usize,
}

/// The entries that windows of the same kind share.
struct Table {
    /// (where a point lies on `board`, multiplier)
    cells: Vec<(usize, u16)>,
    board: (usize, usize),
    base: u32,
    offset: u32,
}

/// A window on its way to a table.
struct Sketch {
    cells: Vec<usize>,
    /// tells dead markers from empty points
    keen: bool,
    /// The same points on the board by which it finds its table. Windows that lie on mirrored points
    /// there share one.
    home: Vec<usize>,
    board: (usize, usize),
}

/// On a large board only the two lines next to an edge are special, and all blocks further in are alike.
/// They read the same tables on every large board, as if each had five places to go: on the edge, one line
/// in, the middle, and the same on the other side. `at` of `last` becomes one of these five.
fn place(at: usize, last: usize) -> usize {
    if at <= last - at { at.min(2) } else { 4 - (last - at).min(2) }
}

impl Features {
    pub fn new(rule: &Rule, w: usize, h: usize) -> Features {
        Self::build(rule, w, h, LARGE || rule.place_mode == PLACE_MARK, false)
    }

    /// With the small blocks in use all the time. A 3×3 block knows everything they know, but
    /// the smaller table meets each of its patterns more often and so learns faster.
    pub fn learning(rule: &Rule, w: usize, h: usize) -> Features {
        Self::build(rule, w, h, true, true)
    }

    fn build(rule: &Rule, w: usize, h: usize, small: bool, always: bool) -> Features {
        let mut shapes: Vec<Sketch> = Vec::new();
        let blocks = |shapes: &mut Vec<Sketch>, bh: usize, bw: usize, keen: bool| {
            if h >= bh && w >= bw {
                for r in 0..=h - bh {
                    for c in 0..=w - bw {
                        let on = |r: usize, c: usize, w: usize| (0..bh * bw).map(|k| (r + k / bw) * w + c + k % bw).collect();
                        let cells: Vec<usize> = on(r, c, w);
                        let (home, board) = if LARGE { (on(place(r, h - bh), place(c, w - bw), bw + 4), (bw + 4, bh + 4)) } else { (cells.clone(), (w, h)) };
                        shapes.push(Sketch { cells, keen, home, board });
                    }
                }
            }
        };
        blocks(&mut shapes, 3, 3, false);
        // A table has room for every pattern on a line of eight points, but not on a longer one. Nor would
        // it ever have seen most of them.
        let mut long = |cells: Vec<usize>| {
            if !LARGE && cells.len() <= 8 {
                shapes.push(Sketch { home: cells.clone(), cells, keen: false, board: (w, h) });
            }
        };
        if rule.line_edge > 0 || rule.line_inner > 0 {
            for r in 0..h {
                long((0..w).map(|c| r * w + c).collect());
            }
            for c in 0..w {
                long((0..h).map(|r| r * w + c).collect());
            }
        }
        if rule.diag.iter().any(|&d| d > 0) {
            for dir in [1i32, -1] {
                for r in 0..h {
                    for c in 0..w {
                        if !(r == 0 || (dir == 1 && c == 0) || (dir == -1 && c == w - 1)) {
                            continue;
                        }
                        let mut cells = Vec::new();
                        let (mut rr, mut cc) = (r as i32, c as i32);
                        while rr < h as i32 && cc >= 0 && cc < w as i32 {
                            cells.push(rr as usize * w + cc as usize);
                            rr += 1;
                            cc += dir;
                        }
                        // length 3 diagonals already sit inside a 3×3 block
                        if cells.len() > 3 {
                            long(cells);
                        }
                    }
                }
            }
        }

        let plain = shapes.len();
        if small {
            // Four points tell whether a square can still be made. More of them would cost a large board too much.
            let sizes: &[(usize, usize)] = if LARGE { &[(2, 2)] } else { &[(2, 3), (3, 2)] };
            for &(bh, bw) in sizes {
                blocks(&mut shapes, bh, bw, true);
            }
        }
        // An 8×8 board has no trained network, and the hand-written weights only fill 3×3 blocks.
        if shapes.len() > MAX_WINDOWS {
            shapes.truncate(plain);
        }

        let mut boards: Vec<((usize, usize), Vec<Vec<usize>>)> = vec![];
        for x in &shapes {
            if !boards.iter().any(|b| b.0 == x.board) {
                boards.push((x.board, symmetries(x.board.0, x.board.1)));
            }
        }
        let mut tables: Vec<Table> = vec![];
        let mut classes: Vec<(Vec<usize>, bool)> = Vec::new();
        let mut offset = [0u32; MAX_WINDOWS];
        let mut len = 0;
        let mut per_cell: Vec<[Vec<(WindowId, u16)>; 2]> = vec![[vec![], vec![]]; MAX_POINTS];
        assert!(shapes.len() <= MAX_WINDOWS, "{} windows", shapes.len());
        for (f, x) in shapes.iter().enumerate() {
            // Pick the mirror image with the smallest cell list as the shared table.
            let maps = &boards.iter().find(|b| b.0 == x.board).unwrap().1;
            let (canon, map) = maps
                .iter()
                .map(|m| {
                    let mut v: Vec<usize> = x.home.iter().map(|&c| m[c]).collect();
                    v.sort_unstable();
                    (v, m)
                })
                .min_by(|a, b| a.0.cmp(&b.0))
                .unwrap();
            let base: u32 = if x.keen { 4 } else { 3 };
            let t = classes.iter().position(|c| c.0 == canon && c.1 == x.keen).unwrap_or_else(|| {
                let cells = canon.iter().enumerate().map(|(slot, &c)| (c, base.pow(slot as u32) as u16)).collect();
                tables.push(Table { cells, board: x.board, base, offset: len });
                len += base.pow(canon.len() as u32);
                classes.push((canon.clone(), x.keen));
                tables.len() - 1
            });
            offset[f] = tables[t].offset;
            for (&c, &home) in x.cells.iter().zip(&x.home) {
                let slot = canon.iter().position(|&x| x == map[home]).unwrap();
                per_cell[c][x.keen as usize].push((f as WindowId, tables[t].cells[slot].1));
            }
        }
        let mut cell = [[0u16; 3]; MAX_POINTS];
        let mut links = Vec::new();
        for (at, [plain, keen]) in cell.iter_mut().zip(per_cell) {
            let start = links.len();
            *at = [start, start + plain.len(), start + plain.len() + keen.len()].map(|x| x as u16);
            links.extend(plain);
            links.extend(keen);
        }
        let total = rule.hand[0] as usize + rule.hand[1] as usize;
        let n = [shapes.len(), if always { shapes.len() } else { plain }];
        Features { n, offset, len: len as usize, tables, cell, links, total, n_points: w * h, plain }
    }

    /// How many windows are read in this phase.
    #[inline(always)]
    pub fn active(&self, phase: Phase) -> usize {
        self.n[(phase != Phase::Place) as usize]
    }

    #[inline]
    pub fn stage(&self, pos: &Pos) -> usize {
        if pos.phase == Phase::Place {
            self.placing_stage(pos.placed)
        } else {
            let live = (pos.bb[0] | pos.bb[1]).len() as usize * 100 / self.n_points;
            // Fifty stones on a large board are few for its size, but still many.
            let full = if LARGE { [60, 35, 15] } else { [80, 60, 40] };
            4 + full.iter().filter(|&&x| live <= x).count()
        }
    }

    #[inline]
    pub fn placing_stage(&self, placed: u8) -> usize {
        (placed as usize * 4 / self.total).min(3)
    }

    /// The windows that contain point `p`, as (window, multiplier).
    #[inline(always)]
    pub fn links_at(&self, p: usize) -> &[(WindowId, u16)] {
        &self.links[self.cell[p][0] as usize..self.cell[p][1] as usize]
    }
    /// Those that also tell dead markers from empty points.
    #[inline(always)]
    pub fn keen_links_at(&self, p: usize) -> &[(WindowId, u16)] {
        &self.links[self.cell[p][1] as usize..self.cell[p][2] as usize]
    }

    /// The points of window `i`, with their multipliers.
    fn window(&self, i: usize) -> Vec<(usize, u16)> {
        let at = |p: usize| self.links[self.cell[p][0] as usize..self.cell[p][2] as usize].iter().filter(move |l| l.0 as usize == i).map(move |l| (p, l.1));
        (0..self.n_points).flat_map(at).collect()
    }

    /// Turns weights learned with the small blocks always in use into weights for `play`, which
    /// drops them wherever dead markers cannot lie. Every 3×3 block takes a share of the
    /// blocks inside it, so the evaluation stays the same and costs less than half.
    pub fn fold(&self, play: &Features, w: &[f32]) -> Vec<f32> {
        let plain = self.plain;
        let big: Vec<_> = (0..plain).map(|i| self.window(i)).filter(|x| x.len() == 9).collect();
        let blocks: Vec<_> = (plain..self.n[0]).map(|i| (i, self.window(i))).collect();
        let holds = |x: &[(usize, u16)], b: &[(usize, u16)]| b.iter().all(|c| x.iter().any(|y| y.0 == c.0));
        let mut out = vec![0.0; play.weights()];
        out[play.len * STAGES..].copy_from_slice(&w[self.len * STAGES..]);
        for stage in 0..STAGES {
            let (from, to) = (&w[stage * self.len..][..self.len], &mut out[stage * play.len..][..play.len]);
            if stage < STAGES / 2 && play.n[0] > plain {
                to.copy_from_slice(from);
                continue;
            }
            let end = (0..plain).map(|i| self.offset[i] as usize + 3usize.pow(self.window(i).len() as u32)).max().unwrap();
            to[..end].copy_from_slice(&from[..end]);
            let mut done = vec![];
            for (i, x) in big.iter().enumerate() {
                if done.contains(&self.offset[i]) {
                    continue;
                }
                done.push(self.offset[i]);
                for (b, cells) in blocks.iter().filter(|b| holds(x, &b.1)) {
                    let share = big.iter().filter(|y| holds(y, cells)).count() as f32;
                    // where the block's index comes from in the index of the 3×3 block
                    let map: Vec<(usize, usize)> = cells.iter().map(|c| (x.iter().find(|y| y.0 == c.0).unwrap().1 as usize, c.1 as usize)).collect();
                    for k in 0..19683 {
                        let at: usize = map.iter().map(|&(m, n)| k / m % 3 * n).sum();
                        to[self.offset[i] as usize + k] += from[self.offset[*b] as usize + at] / share;
                    }
                }
            }
        }
        out
    }

    /// For every entry of a stage, the first one that means the same: a window that is its
    /// own mirror image shows each pattern twice, once reflected.
    pub fn twins(&self) -> Vec<u32> {
        let mut out: Vec<u32> = (0..self.len as u32).collect();
        for t in &self.tables {
            let turned = |m: &Vec<usize>| t.cells.iter().map(|c| Some((c.1 as u32, t.cells.iter().find(|x| x.0 == m[c.0])?.1 as u32))).collect::<Option<Vec<_>>>();
            let turns: Vec<_> = symmetries(t.board.0, t.board.1).iter().filter_map(turned).collect();
            for k in 0..t.base.pow(t.cells.len() as u32) {
                let turn = |x: &Vec<(u32, u32)>| x.iter().map(|&(m, n)| k / m % t.base * n).sum::<u32>();
                out[(t.offset + k) as usize] = t.offset + turns.iter().map(turn).min().unwrap();
            }
        }
        out
    }

    /// How many entries of a stage are ever read. Those of the windows that see dead
    /// markers come last, and are of no use once placing has ended.
    fn used(&self, stage: usize) -> usize {
        if stage < STAGES / 2 || self.n[0] == self.plain { self.len } else { self.offset[self.plain] as usize }
    }

    /// Total number of weights, tables first and stone counts last.
    pub fn weights(&self) -> usize {
        self.len * STAGES + MATERIAL
    }
}

/// Board symmetries as point maps: eight for a square board, four otherwise.
pub fn symmetries(w: usize, h: usize) -> Vec<Vec<usize>> {
    let mut out = Vec::new();
    for t in 0..if w == h { 8 } else { 4 } {
        out.push(
            (0..w * h)
                .map(|p| {
                    let (mut r, mut c) = (p / w, p % w);
                    if t & 1 != 0 {
                        r = h - 1 - r;
                    }
                    if t & 2 != 0 {
                        c = w - 1 - c;
                    }
                    if t & 4 != 0 {
                        std::mem::swap(&mut r, &mut c);
                    }
                    r * w + c
                })
                .collect(),
        );
    }
    out
}

/// Table indices for both sides' points of view, kept in step with the position.
#[derive(Clone, Copy)]
pub struct Acc {
    pub idx: [[u16; MAX_WINDOWS]; 2],
}

pub struct Tracker<'a> {
    pub f: &'a Features,
    pub acc: &'a mut Acc,
}

impl Watch for Tracker<'_> {
    #[inline(always)]
    fn cell(&mut self, phase: Phase, p: usize, old: u8, new: u8) {
        // state as seen by each side: own 1, enemy 2, dead 3
        const SEEN: [[u16; 4]; 2] = [[0, 1, 2, 3], [0, 2, 1, 3]];
        for v in 0..2 {
            let (o, n) = (SEEN[v][old as usize], SEEN[v][new as usize]);
            let idx = &mut self.acc.idx[v];
            idx.step(self.f.links_at(p), (n % 3).wrapping_sub(o % 3));
            if self.f.active(phase) == self.f.n[0] {
                idx.step(self.f.keen_links_at(p), n.wrapping_sub(o));
            }
        }
    }
}

/// Moves the indices of some windows along when one of their points changes by `d`.
pub trait Step {
    fn step(&mut self, links: &[(WindowId, u16)], d: u16);
}
impl Step for [u16; MAX_WINDOWS] {
    #[inline(always)]
    fn step(&mut self, links: &[(WindowId, u16)], d: u16) {
        for &(f, m) in links {
            let e = &mut self[f as usize];
            *e = e.wrapping_add(m.wrapping_mul(d));
        }
    }
}

impl Acc {
    pub fn new(f: &Features, pos: &Pos) -> Acc {
        let mut acc = Acc { idx: [[0; MAX_WINDOWS]; 2] };
        let mut t = Tracker { f, acc: &mut acc };
        for p in 0..f.n_points {
            let c = pos.cell(p);
            if c != 0 {
                t.cell(pos.phase, p, 0, c);
            }
        }
        acc
    }
}

/// A position with its evaluation indices.
#[derive(Clone, Copy)]
pub struct Node {
    pub pos: Pos,
    pub acc: Acc,
}

impl Node {
    pub fn new(g: &Game, pos: Pos) -> Node {
        Node { pos, acc: Acc::new(&g.feats, &pos) }
    }
    #[inline(always)]
    pub fn child(&self, g: &Game, a: Act) -> Node {
        let mut n = *self;
        n.pos.apply_with(g, a, &mut Tracker { f: &g.feats, acc: &mut n.acc });
        n
    }
}

pub struct Net {
    pub w: Vec<i16>,
}

/// Every pair of stone counts of a large board cannot have an entry of its own. What tells most is by
/// how many stones a side leads, in steps that grow with the lead, and how many there are in all.
const LEADS: [usize; 17] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16, 20, 28, 40, 60, 90];
/// Up to this many in all, each number has its own entry.
const FEW: usize = 12;

fn counts(own: usize, foe: usize, n: usize) -> (usize, usize) {
    if !LARGE {
        return (own.min(COUNTS - 1), foe.min(COUNTS - 1));
    }
    let lead = LEADS.partition_point(|&l| l <= own.abs_diff(foe)) - 1;
    let all = own + foe;
    (if own < foe { 16 - lead } else { 16 + lead }, if all <= FEW { all } else { (FEW + (all - FEW) * (COUNTS - 1 - FEW) / (n - FEW)).min(COUNTS - 1) })
}

/// The lead and the number of all stones that an entry stands for.
fn stones_of(a: usize, b: usize, n: usize) -> (f32, usize) {
    if !LARGE {
        return (a as f32 - b as f32, a + b);
    }
    let lead = LEADS[a.abs_diff(16)] as f32;
    (if a < 16 { -lead } else { lead }, if b <= FEW { b } else { FEW + (b - FEW) * (n - FEW) / (COUNTS - 1 - FEW) })
}

pub fn material_index(g: &Game, pos: &Pos, side: usize) -> usize {
    let group = match pos.patience(g) {
        _ if pos.phase == Phase::Place => 0,
        21.. => 1,
        11..=20 => 2,
        6..=10 => 3,
        3..=5 => 4,
        _ => 5,
    };
    // Where the stones taken are compared, a side that began with fewer counts as having those too.
    let level = g.rule.quiet_result == QUIET_TAKEN && pos.phase != Phase::Place;
    let count = |s: usize| {
        let missing = if level { g.rule.hand[1 - s].saturating_sub(g.rule.hand[s]) } else { 0 };
        pos.bb[s].len() as usize + missing as usize
    };
    let (a, b) = counts(count(side), count(1 - side), g.n);
    (group * COUNTS + a) * COUNTS + b
}

/// Networks ship rounded to steps of this size. Steps of 4 cost nothing that 2000 games
/// could show, steps of 8 about 30 Elo.
const STEP: i32 = 4;
/// The byte that says that a weight too large for one byte follows in two.
const WIDE: u8 = 255;

impl Net {
    /// The form in which networks ship: symmetric twins once, rounded, each stage as its
    /// difference from the one before, one byte for most weights, and tables that are never
    /// read left out.
    pub fn pack(&self, g: &Game) -> Vec<u8> {
        let f = &g.feats;
        let twins = f.twins();
        let mut out = vec![];
        let mut last = vec![0; f.len];
        for stage in 0..STAGES {
            if stage == STAGES / 2 {
                last.fill(0);
            }
            let mut sum = vec![(0, 0); f.used(stage)];
            for (&w, &t) in self.w[stage * f.len..][..f.used(stage)].iter().zip(&twins) {
                sum[t as usize].0 += w as i32;
                sum[t as usize].1 += 1;
            }
            for ((total, n), last) in sum.into_iter().zip(&mut last).filter(|x| x.0 .1 > 0) {
                let v = (total as f32 / (n * STEP) as f32).round() as i32;
                let v = v - std::mem::replace(last, v);
                // The sign goes into the lowest bit, which leaves most bytes small.
                let v = if v > 0 { 2 * v - 1 } else { -2 * v } as u16;
                if v < WIDE as u16 {
                    out.push(v as u8);
                } else {
                    out.push(WIDE);
                    out.extend(v.to_le_bytes());
                }
            }
        }
        out.extend(self.w[f.len * STAGES..].iter().flat_map(|w| w.to_le_bytes()));
        out
    }

    /// `None` if the bytes are not a network for this rule set.
    pub fn unpack(g: &Game, b: &[u8]) -> Option<Net> {
        let f = &g.feats;
        let twins = f.twins();
        let mut w = vec![0i16; f.weights()];
        let mut bytes = b.iter();
        let mut next = || bytes.next().map_or(0, |&x| x as i32);
        let mut last = vec![0; f.len];
        for stage in 0..STAGES {
            if stage == STAGES / 2 {
                last.fill(0);
            }
            let w = &mut w[stage * f.len..][..f.used(stage)];
            for k in 0..w.len() {
                w[k] = if twins[k] as usize == k {
                    let v = match next() {
                        x if x == WIDE as i32 => next() | next() << 8,
                        x => x,
                    };
                    last[k] += if v & 1 == 1 { v / 2 + 1 } else { -v / 2 };
                    (last[k] * STEP) as i16
                } else {
                    w[twins[k] as usize]
                };
            }
        }
        let counts = Some(bytes.as_slice()).filter(|x| x.len() == MATERIAL * 2)?;
        for (x, c) in w[f.len * STAGES..].iter_mut().zip(counts.chunks_exact(2)) {
            *x = i16::from_le_bytes([c[0], c[1]]);
        }
        Some(Net { w })
    }

    /// Knows only that more stones is better.
    pub fn material(g: &Game) -> Net {
        let mut w = vec![0i16; g.feats.weights()];
        let base = g.feats.len * STAGES;
        // When the quiet moves run out a lead is either the game or, in a draw, nothing.
        let late: [f32; GROUPS] = if g.rule.quiet_result > 0 { [1.0, 1.0, 1.1, 1.4, 2.0, 4.0] } else { [1.0, 1.0, 0.9, 0.7, 0.5, 0.25] };
        for (group, worth) in late.iter().enumerate() {
            for a in 0..COUNTS {
                for b in 0..COUNTS {
                    let (lead, all) = stones_of(a, b, g.n);
                    let diff = lead / (all.max(6) as f32).sqrt();
                    w[base + (group * COUNTS + a) * COUNTS + b] = (diff * 1.6 * SCALE * worth) as i16;
                }
            }
        }
        Net { w }
    }

    /// Hand-written weights: finished squares, squares one stone short, and stone counts.
    /// Used for custom rule sets that have no trained network, and as the yardstick
    /// the trained networks are measured against.
    pub fn crafted(g: &Game) -> Net {
        let mut net = Net::material(g);
        let f = &g.feats;
        if g.rule.square == 0 {
            return net;
        }
        // How many 3×3 blocks contain each 2×2 square, so that shares add up to one.
        let (w, h) = (g.w as i32, g.h as i32);
        let covers = |r: i32, c: i32| {
            let mut n = 0;
            for br in r - 1..=r {
                for bc in c - 1..=c {
                    if br >= 0 && bc >= 0 && br + 3 <= h && bc + 3 <= w {
                        n += 1;
                    }
                }
            }
            n.max(1) as f32
        };
        let mut done: Vec<u32> = vec![];
        let mut i = 0;
        for r in 0..=h - 3 {
            for c in 0..=w - 3 {
                let off = f.offset[i];
                i += 1;
                if done.contains(&off) {
                    continue;
                }
                done.push(off);
                for idx in 0..19683usize {
                    let mut cell = [0u8; 9];
                    let mut k = idx;
                    for x in cell.iter_mut() {
                        *x = (k % 3) as u8;
                        k /= 3;
                    }
                    let mut v = [0f32; 2];
                    for (j, q) in [[0, 1, 3, 4], [1, 2, 4, 5], [3, 4, 6, 7], [4, 5, 7, 8]].iter().enumerate() {
                        let own = q.iter().filter(|&&x| cell[x] == 1).count();
                        let foe = q.iter().filter(|&&x| cell[x] == 2).count();
                        let share = 1.0 / covers(r + j as i32 / 2, c + j as i32 % 2);
                        let val = |n: usize| match n {
                            4 => [0.30, 0.45],
                            3 => [0.35, 0.40],
                            2 => [0.06, 0.03],
                            _ => [0.0, 0.0],
                        };
                        if foe == 0 {
                            let x = val(own);
                            v[0] += x[0] * share;
                            v[1] += x[1] * share;
                        } else if own == 0 {
                            let x = val(foe);
                            v[0] -= x[0] * share * 0.8;
                            v[1] -= x[1] * share * 0.8;
                        }
                    }
                    for st in 0..STAGES {
                        net.w[st * f.len + off as usize + idx] = (v[(st >= 4) as usize] * SCALE) as i16;
                    }
                }
            }
        }
        net
    }

    /// How the tables' sum changes for one side when point `p` changes. `d3` and `d4` are
    /// the steps in what that side sees there, without and with dead markers.
    #[inline(always)]
    pub fn shift(&self, f: &Features, stage: usize, idx: &[u16; MAX_WINDOWS], p: usize, d3: u16, d4: u16) -> i32 {
        let base = stage * f.len;
        let change = |links: &[(WindowId, u16)], d: u16| {
            let mut sum = 0;
            for &(i, m) in links {
                let i = i as usize;
                let at = base + f.offset[i] as usize;
                let new = idx[i].wrapping_add(m.wrapping_mul(d));
                // SAFETY: as in `eval`, for a change that is possible on the board.
                sum += unsafe { *self.w.get_unchecked(at + new as usize) as i32 - *self.w.get_unchecked(at + idx[i] as usize) as i32 };
            }
            sum
        };
        let sum = change(f.links_at(p), d3);
        if stage < STAGES / 2 { sum + change(f.keen_links_at(p), d4) } else { sum }
    }

    /// Log-odds × SCALE for `side`, as if it were `side`'s turn.
    #[inline]
    pub fn eval(&self, g: &Game, n: &Node, side: usize) -> i32 {
        let f = &g.feats;
        let base = f.stage(&n.pos) * f.len;
        let mut sum = 0i32;
        let idx = &n.acc.idx[side];
        for i in 0..f.active(n.pos.phase) {
            // SAFETY: indices stay inside their table by construction; `w` is sized by `weights()`.
            sum += unsafe { *self.w.get_unchecked(base + f.offset[i] as usize + idx[i] as usize) } as i32;
        }
        sum + self.w[f.len * STAGES + material_index(g, &n.pos, side)] as i32
    }
}
