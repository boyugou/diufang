//! Principal variation search with iterative deepening, a transposition table,
//! late-move reductions and a capture-only quiescence search.

use crate::eval::{Net, Node, Step, MAX_FEATS};
use crate::pos::*;
use crate::rules::*;

pub const MATE: i32 = 30_000;
pub const INF: i32 = 32_000;
pub const WON: i32 = MATE - 1000;
const EVAL_CAP: i32 = 20_000;
/// About what a captured stone is worth.
const STONE: i32 = 250;
/// What going round in circles is worth to the side with more stones, where they are
/// counted in the end. Less than a clear win, so that it still prefers to finish the game.
const AHEAD: i32 = 1500;

#[derive(Clone, Copy, Default)]
struct Entry {
    key: u32,
    best: u16,
    score: i16,
    depth: i8,
    flag: u8,
}
const EXACT: u8 = 1;
const LOWER: u8 = 2;
const UPPER: u8 = 3;

#[derive(Clone, Copy, Debug)]
pub struct RootMove {
    pub action: u16,
    pub score: i32,
    pub depth: i32,
}

pub struct Limits {
    pub depth: i32,
    pub nodes: u64,
    /// absolute time in the units of `clock`
    pub deadline: f64,
}

pub struct Searcher {
    tt: Vec<Entry>,
    mask: usize,
    killers: [[u16; 2]; 128],
    history: Vec<i32>,
    lmr: [[i8; 64]; 32],
    /// Keys of the positions since the last capture, first those of the game, then those
    /// on the way to the node being searched.
    pub path: Vec<u64>,
    /// how many of them belong to the game
    trunk: usize,
    pub nodes: u64,
    limit_nodes: u64,
    deadline: f64,
    clock: fn() -> f64,
    pub stopped: bool,
    /// ordered actions of every node on the current path: order, action, gain
    list: Vec<(i32, u16, u8)>,
    /// The trainer learns from what the search looks at: every `sample` nodes, the
    /// position being evaluated goes into `samples`. 0 means never.
    #[cfg(not(target_arch = "wasm32"))]
    pub sample: u64,
    #[cfg(not(target_arch = "wasm32"))]
    pub samples: Vec<Pos>,
}

/// Steps in what the enemy sees of a point when one of our stones leaves or arrives.
const LEAVES: u16 = 2u16.wrapping_neg();
const ARRIVES: u16 = 2;

fn terminal(pos: &Pos, side: u8, ply: usize) -> i32 {
    match pos.winner {
        DRAW => 0,
        w if w == side => MATE - ply as i32,
        _ => ply as i32 - MATE,
    }
}

/// What a position is filed under in the table. Unlike a repetition, a stored score depends
/// on how many quiet moves are left.
fn entry_key(pos: &Pos) -> u64 {
    pos.key() ^ (pos.quiet as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15)
}

impl Searcher {
    pub fn new(tt_bits: u32, clock: fn() -> f64) -> Searcher {
        let mut lmr = [[0i8; 64]; 32];
        for (d, row) in lmr.iter_mut().enumerate().skip(1) {
            for (i, r) in row.iter_mut().enumerate().skip(1) {
                *r = (0.4 + (d as f32).ln() * (i as f32).ln() / 1.9) as i8;
            }
        }
        Searcher {
            tt: vec![Entry::default(); 1 << tt_bits],
            mask: (1 << tt_bits) - 1,
            killers: [[NO_ACTION; 2]; 128],
            history: vec![0; 2 * 65 * 64],
            lmr,
            path: Vec::with_capacity(256),
            trunk: 0,
            nodes: 0,
            limit_nodes: u64::MAX,
            deadline: f64::MAX,
            clock,
            stopped: false,
            list: Vec::with_capacity(4096),
            #[cfg(not(target_arch = "wasm32"))]
            sample: 0,
            #[cfg(not(target_arch = "wasm32"))]
            samples: vec![],
        }
    }

    pub fn clear(&mut self) {
        self.tt.fill(Entry::default());
        self.history.fill(0);
        self.killers = [[NO_ACTION; 2]; 128];
    }

    pub fn begin(&mut self, lim: &Limits) {
        self.nodes = 0;
        self.limit_nodes = lim.nodes;
        self.deadline = lim.deadline;
        self.stopped = false;
        self.trunk = self.path.len();
        self.killers = [[NO_ACTION; 2]; 128];
        self.list.clear();
        for h in self.history.iter_mut() {
            *h /= 8;
        }
    }

    #[inline]
    fn hist_index(side: usize, a: u16) -> usize {
        let from = if a & KIND == MOVE { from_of(a) } else { 64 };
        (side * 65 + from) * 64 + to_of(a)
    }

    #[inline]
    fn tick(&mut self) -> bool {
        self.nodes += 1;
        if self.nodes & 511 == 0 && (self.nodes >= self.limit_nodes || (self.clock)() >= self.deadline) {
            self.stopped = true;
        }
        self.stopped
    }

    fn probe(&self, key: u64) -> Option<Entry> {
        let e = self.tt[key as usize & self.mask];
        (e.flag != 0 && e.key == (key >> 32) as u32).then_some(e)
    }

    fn store(&mut self, key: u64, best: u16, score: i32, depth: i32, flag: u8, ply: usize) {
        let s = if score > WON {
            score + ply as i32
        } else if score < -WON {
            score - ply as i32
        } else {
            score
        };
        let slot = &mut self.tt[key as usize & self.mask];
        let k = (key >> 32) as u32;
        if slot.flag == 0 || slot.key != k || depth + 2 >= slot.depth as i32 || flag == EXACT {
            let best = if best == NO_ACTION && slot.key == k { slot.best } else { best };
            *slot = Entry { key: k, best, score: s as i16, depth: depth as i8, flag };
        }
    }

    /// Value of playing `a`, for the side that plays it.
    pub fn value(&mut self, g: &Game, net: &Net, n: &Node, a: u16, depth: i32, alpha: i32, beta: i32, ply: usize) -> i32 {
        let c = n.child(g, a);
        self.down(g, net, n.pos.side, &c, depth, alpha, beta, ply)
    }

    #[inline]
    fn down(&mut self, g: &Game, net: &Net, side: u8, c: &Node, depth: i32, alpha: i32, beta: i32, ply: usize) -> i32 {
        if c.pos.phase == Phase::Over {
            self.nodes += 1;
            return terminal(&c.pos, side, ply + 1);
        }
        if c.pos.side == side {
            self.ab(g, net, c, depth, alpha, beta, ply + 1)
        } else {
            -self.ab(g, net, c, depth, -beta, -alpha, ply + 1)
        }
    }

    /// The value of a position that has occurred before, if that settles it. Only the limit
    /// on quiet moves ends a game that goes round in circles.
    fn again(&self, g: &Game, pos: &Pos, key: u64) -> Option<i32> {
        let lead = pos.lead(g, pos.side as usize);
        // The enemy may leave the circle at a point the game has passed, but this search
        // has not looked at. That matters only where circling wins.
        let from = if lead == 0 { 0 } else { self.trunk };
        self.path[from..].contains(&key).then_some(lead.signum() * AHEAD)
    }

    fn static_eval(&self, g: &Game, net: &Net, n: &Node) -> i32 {
        net.eval(g, n, n.pos.side as usize).clamp(-EVAL_CAP, EVAL_CAP)
    }

    /// Order captures by how good the board looks afterwards; keep the best few.
    fn take_node(&mut self, g: &Game, net: &Net, n: &Node, depth: i32, mut alpha: i32, beta: i32, ply: usize) -> i32 {
        let side = n.pos.side;
        let foe = 1 - side as usize;
        let key = entry_key(&n.pos);
        let hint = self.probe(key).map_or(NO_ACTION, |e| e.best);
        // Seen by the enemy, who loses the stone, or watches us lift our own.
        let (d3, d4) = match () {
            _ if n.pos.yielding => (LEAVES, LEAVES),
            _ if n.pos.phase == Phase::Place && g.rule.place_mode == PLACE_MARK => (1u16.wrapping_neg(), 2),
            _ => (1u16.wrapping_neg(), 1u16.wrapping_neg()),
        };
        let stage = g.feats.stage(&n.pos);
        let mut list = [(0, 0u16); MAX_POINTS];
        let mut k = 0;
        let mut t = n.pos.targets(g);
        while t != 0 {
            let p = t.trailing_zeros() as usize;
            t &= t - 1;
            let a = TAKE | p as u16;
            list[k] = (if a == hint { INF } else { -net.shift(&g.feats, stage, &n.acc.idx[foe], p, d3, d4) }, a);
            k += 1;
        }
        let list = &mut list[..k];
        list.sort_unstable_by(|a, b| b.0.cmp(&a.0));
        let pv = beta - alpha > 1;
        let width = match depth {
            i32::MIN..=0 => 1,
            1 => 2,
            2 => 3,
            3 => 4,
            4 => 5,
            _ => 7,
        } + if pv && depth > 1 { 3 } else { 0 };
        let next = if n.pos.phase == Phase::Press { depth - 1 } else { depth };
        let (mut best, mut best_a, a0) = (-INF, NO_ACTION, alpha);
        for (i, &(_, a)) in list.iter().take(width as usize).enumerate() {
            let c = n.child(g, a);
            let v = if i == 0 {
                self.down(g, net, side, &c, next, alpha, beta, ply)
            } else {
                let v = self.down(g, net, side, &c, next, alpha, alpha + 1, ply);
                if v > alpha && v < beta {
                    self.down(g, net, side, &c, next, alpha, beta, ply)
                } else {
                    v
                }
            };
            if self.stopped {
                return best.max(v);
            }
            if v > best {
                best = v;
                best_a = a;
                alpha = alpha.max(v);
                if alpha >= beta {
                    break;
                }
            }
        }
        if depth > 0 {
            let flag = if best >= beta { LOWER } else if best > a0 { EXACT } else { UPPER };
            self.store(key, best_a, best, depth, flag, ply);
        }
        best
    }

    fn quiesce(&mut self, g: &Game, net: &Net, n: &Node, qd: i32, mut alpha: i32, beta: i32, ply: usize) -> i32 {
        #[cfg(not(target_arch = "wasm32"))]
        if self.sample > 0 && self.nodes % self.sample == 0 {
            self.samples.push(n.pos);
        }
        let stand = self.static_eval(g, net, n);
        if stand >= beta || qd <= -5 || ply > 120 {
            return stand;
        }
        let mut best = stand;
        alpha = alpha.max(stand);
        let pos = &n.pos;
        let s = pos.side as usize;
        let own = pos.bb[s];
        let mut acts: [(u8, u16); 64] = [(0, 0); 64];
        let mut k = 0;
        let all_empty = pos.empty(g);
        let mut spots = g.ripe(own)
            & match pos.phase {
                Phase::Place if g.rule.place_mode == PLACE_NONE => 0,
                Phase::Place => pos.open(g),
                _ => all_empty,
            };
        while spots != 0 {
            let p = spots.trailing_zeros() as usize;
            spots &= spots - 1;
            if pos.phase == Phase::Place {
                if k < 64 {
                    acts[k] = (g.gain_at(own, p), PLACE | p as u16);
                    k += 1;
                }
            } else {
                // Movement is reversible, so reach(p) finds the stones that can come here.
                let mut from = g.reach_from(p, all_empty) & own;
                while from != 0 {
                    let f = from.trailing_zeros() as usize;
                    from &= from - 1;
                    let a = mk_move(f, p);
                    let gain = pos.gain_of(g, a);
                    if gain > 0 && k < 64 {
                        acts[k] = (gain, a);
                        k += 1;
                    }
                }
            }
        }
        let acts = &mut acts[..k];
        acts.sort_unstable_by(|a, b| b.0.cmp(&a.0));
        for &(gain, a) in acts.iter() {
            // The biggest gain comes first. If it cannot catch up, none can, unless it ends the game.
            if stand + STONE * gain as i32 + 60 < alpha && pos.bb[1 - s].count_ones() >= g.rule.lose_below as u32 + gain as u32 {
                break;
            }
            let c = n.child(g, a);
            let v = self.down(g, net, pos.side, &c, qd - 1, alpha, beta, ply);
            if self.stopped {
                return best;
            }
            if v > best {
                best = v;
                alpha = alpha.max(v);
                if alpha >= beta {
                    break;
                }
            }
        }
        best
    }

    /// Is `a` legal here? Asked only of actions from the table, where two positions can collide.
    fn fits(g: &Game, pos: &Pos, a: u16) -> bool {
        let to = to_of(a);
        match a & KIND {
            PLACE => pos.phase == Phase::Place && to < g.n && pos.open(g) & bit(to) != 0,
            MOVE => {
                let from = from_of(a);
                pos.phase == Phase::Move && to < g.n && from < g.n && pos.bb[pos.side as usize] & bit(from) != 0 && g.reach(from, pos.empty(g)) & bit(to) != 0
            }
            _ => false,
        }
    }

    /// Appends every action but `skip` to `self.list`, best first as far as the first `enough`.
    /// Near the leaves history decides; from depth 3 on, what the enemy would think of the
    /// board afterwards.
    #[allow(clippy::too_many_arguments)]
    fn order(&mut self, g: &Game, net: &Net, n: &Node, depth: i32, ply: usize, skip: u16, enough: usize) {
        let s = n.pos.side as usize;
        let (own, foe) = (n.pos.bb[s], n.pos.bb[1 - s]);
        let f = &g.feats;
        let look = depth >= 3;
        let killers = self.killers[ply];
        let first = self.list.len();
        let (list, history) = (&mut self.list, &self.history);
        let (ripe, wanted, formed) = (g.ripe(own), g.ripe(foe), g.formed(own));
        let gain_of = |a: u16| if ripe & bit(to_of(a)) != 0 { n.pos.gain_of(g, a) } else { 0 };
        let mut push = |a: u16, gain: u8, shift: i32, opens: bool| {
            let mut o = if gain > 0 {
                (1 << 24) + gain as i32 * 4096
            } else {
                let past = history[Self::hist_index(s, a)];
                let block = if wanted & bit(to_of(a)) != 0 { g.gain_at(foe, to_of(a)) as i32 } else { 0 };
                let calm = if look { past / 32 - shift + block * 300 } else { past / 8 + block * 3000 };
                calm + if killers.contains(&a) { 1500 } else { 0 }
            };
            if opens && gain == 0 {
                o += 250; // opening a square to close it again
            }
            list.push((o, a, gain));
        };
        if n.pos.phase == Phase::Place {
            let stage = f.placing_stage(n.pos.placed + 1);
            let mut open = n.pos.open(g);
            while open != 0 {
                let p = open.trailing_zeros() as usize;
                open &= open - 1;
                let a = PLACE | p as u16;
                if a != skip {
                    let gain = gain_of(a);
                    let shift = if look && gain == 0 { net.shift(f, stage, &n.acc.idx[1 - s], p, ARRIVES, ARRIVES) } else { 0 };
                    push(a, gain, shift, false);
                }
            }
        } else {
            let stage = f.stage(&n.pos);
            let empty = n.pos.empty(g);
            let mut movers = own;
            while movers != 0 {
                let p = movers.trailing_zeros() as usize;
                movers &= movers - 1;
                let mut reach = g.reach(p, empty);
                if reach == 0 {
                    continue;
                }
                let opens = formed & bit(p) != 0;
                // Lift the stone once, then try it on every point it can reach.
                let mut idx: [u16; MAX_FEATS] = n.acc.idx[1 - s];
                let mut lift = 0;
                if look {
                    lift = net.shift(f, stage, &idx, p, LEAVES, LEAVES);
                    idx.step(f.links_at(p), LEAVES);
                }
                while reach != 0 {
                    let q = reach.trailing_zeros() as usize;
                    reach &= reach - 1;
                    let a = mk_move(p, q);
                    if a != skip {
                        let gain = gain_of(a);
                        let shift = if look && gain == 0 { lift + net.shift(f, stage, &idx, q, ARRIVES, ARRIVES) } else { 0 };
                        push(a, gain, shift, opens);
                    }
                }
            }
        }
        let list = &mut self.list[first..];
        if enough < list.len() {
            list.select_nth_unstable_by(enough, |a, b| b.0.cmp(&a.0));
        }
        let k = enough.min(list.len());
        list[..k].sort_unstable_by(|a, b| b.0.cmp(&a.0));
    }

    fn ab(&mut self, g: &Game, net: &Net, n: &Node, depth: i32, mut alpha: i32, beta: i32, ply: usize) -> i32 {
        if self.tick() {
            return 0;
        }
        if n.pos.pending > 0 {
            return self.take_node(g, net, n, depth, alpha, beta, ply);
        }
        if depth <= 0 {
            return self.quiesce(g, net, n, depth, alpha, beta, ply);
        }
        let here = n.pos.key();
        let moving = n.pos.phase == Phase::Move;
        if moving {
            if let Some(v) = self.again(g, &n.pos, here) {
                return v;
            }
        }
        if ply >= 120 {
            return self.static_eval(g, net, n);
        }
        let pv = beta - alpha > 1;
        let key = entry_key(&n.pos);
        let mut tt_move = NO_ACTION;
        if let Some(e) = self.probe(key) {
            if Self::fits(g, &n.pos, e.best) {
                tt_move = e.best;
            }
            if e.depth as i32 >= depth && !pv {
                let mut s = e.score as i32;
                if s > WON {
                    s -= ply as i32
                } else if s < -WON {
                    s += ply as i32
                }
                match e.flag {
                    EXACT => return s,
                    LOWER if s >= beta => return s,
                    UPPER if s <= alpha => return s,
                    _ => {}
                }
            }
        }
        let side = n.pos.side;
        let s = side as usize;
        let stand = if depth <= 4 && !pv { self.static_eval(g, net, n) } else { 0 };
        // So far ahead that a few more plies will hardly change it.
        if depth <= 4 && !pv && stand - 120 * depth >= beta && beta.abs() < WON {
            return stand;
        }
        let hopeless = depth <= 2 && !pv && stand + 180 * depth + 120 < alpha;
        if moving {
            self.path.push(here);
        }
        // How many actions a node this close to the leaves tries before it gives up.
        let many = if depth <= 2 && !pv { 6 + depth as usize * 6 } else { usize::MAX };
        // The table's move often ends the search here, so the others wait until it has failed.
        let from = self.list.len();
        if tt_move != NO_ACTION {
            self.list.push((0, tt_move, n.pos.gain_of(g, tt_move)));
        } else {
            self.order(g, net, n, depth, ply, NO_ACTION, many.saturating_add(1));
        }
        let (mut best, mut best_a, a0) = (-INF, NO_ACTION, alpha);
        let mut i = 0;
        loop {
            if i == 1 && tt_move != NO_ACTION {
                self.order(g, net, n, depth, ply, tt_move, many);
            }
            let Some(&(_, a, gain)) = self.list.get(from + i) else { break };
            let quiet = gain == 0;
            if quiet && best > -WON && (i > many || (hopeless && i > 2)) {
                break;
            }
            let c = n.child(g, a);
            let v = if i == 0 {
                self.down(g, net, side, &c, depth - 1, alpha, beta, ply)
            } else {
                let mut r = 0;
                if quiet && depth >= 2 && i >= 2 {
                    r = self.lmr[depth.min(31) as usize][i.min(63)] as i32;
                    if pv && r > 0 {
                        r -= 1;
                    }
                    r = r.min(depth - 1);
                }
                let mut v = self.down(g, net, side, &c, depth - 1 - r, alpha, alpha + 1, ply);
                if v > alpha && r > 0 {
                    v = self.down(g, net, side, &c, depth - 1, alpha, alpha + 1, ply);
                }
                if v > alpha && v < beta {
                    v = self.down(g, net, side, &c, depth - 1, alpha, beta, ply);
                }
                v
            };
            if self.stopped {
                break;
            }
            if v > best {
                best = v;
                best_a = a;
                if v > alpha {
                    alpha = v;
                    if alpha >= beta {
                        if quiet {
                            self.reward(s, depth, ply, from, i);
                        }
                        break;
                    }
                }
            }
            i += 1;
        }
        self.list.truncate(from);
        if moving {
            self.path.pop();
        }
        if self.stopped {
            return best.max(-INF + 1);
        }
        let flag = if best >= beta { LOWER } else if best > a0 { EXACT } else { UPPER };
        self.store(key, best_a, best, depth, flag, ply);
        best
    }

    /// The quiet action at `from + i` refuted the enemy; the quiet ones before it did not.
    fn reward(&mut self, s: usize, depth: i32, ply: usize, from: usize, i: usize) {
        let a = self.list[from + i].1;
        if self.killers[ply][0] != a {
            self.killers[ply] = [a, self.killers[ply][0]];
        }
        let h = &mut self.history[Self::hist_index(s, a)];
        *h += depth * depth * 16 - *h * depth * depth / 2048;
        for &(_, b, gain) in &self.list[from..from + i] {
            if gain == 0 {
                let h = &mut self.history[Self::hist_index(s, b)];
                *h -= depth * depth * 4 + *h * depth * depth / 4096;
            }
        }
    }

    /// Root moves in a sensible first order.
    pub fn root_moves(&mut self, g: &Game, net: &Net, n: &Node) -> Vec<RootMove> {
        let mut acts = Actions::new();
        n.pos.actions(g, &mut acts);
        let s = n.pos.side;
        let mut v: Vec<RootMove> = acts
            .as_slice()
            .iter()
            .map(|&a| {
                let c = n.child(g, a);
                let mut score = if c.pos.phase == Phase::Over {
                    terminal(&c.pos, s, 1)
                } else {
                    -net.eval(g, &c, 1 - s as usize)
                };
                score += n.pos.gain_of(g, a) as i32 * 400;
                RootMove { action: a, score, depth: 0 }
            })
            .collect();
        v.sort_by(|a, b| b.score.cmp(&a.score));
        v
    }

    /// Iterative deepening. The best move comes first in the result.
    pub fn think(&mut self, g: &Game, net: &Net, n: &Node, lim: &Limits, mut on_depth: impl FnMut(&[RootMove], u64)) -> Vec<RootMove> {
        self.begin(lim);
        let mut moves = self.root_moves(g, net, n);
        if moves.len() <= 1 {
            return moves;
        }
        for depth in 1..=lim.depth {
            let mut alpha = -INF;
            let mut done = 0;
            for i in 0..moves.len() {
                let a = moves[i].action;
                let v = if i == 0 {
                    // The score rarely moves far from one depth to the next, and a narrow window is cheaper.
                    let last = moves[0].score;
                    let near = if depth >= 4 && last.abs() < WON { 60 } else { INF };
                    let (low, high) = ((last - near).max(-INF), (last + near).min(INF));
                    let v = self.value(g, net, n, a, depth - 1, low, high, 0);
                    if (v <= low || v >= high) && near < INF && !self.stopped {
                        self.value(g, net, n, a, depth - 1, if v <= low { -INF } else { low }, if v >= high { INF } else { high }, 0)
                    } else {
                        v
                    }
                } else {
                    let v = self.value(g, net, n, a, depth - 1, alpha, alpha + 1, 0);
                    if v > alpha && !self.stopped {
                        self.value(g, net, n, a, depth - 1, alpha, INF, 0)
                    } else {
                        v
                    }
                };
                if self.stopped {
                    break;
                }
                done += 1;
                if v > alpha {
                    alpha = v;
                    moves[i].score = v;
                    moves[i].depth = depth;
                    let m = moves.remove(i);
                    moves.insert(0, m);
                }
            }
            if done == moves.len() {
                on_depth(&moves, self.nodes);
            }
            if self.stopped || alpha > WON || alpha < -WON {
                break;
            }
        }
        moves
    }

    /// Every root move with an exact score; used for hints and for the weaker levels.
    pub fn rank(&mut self, g: &Game, net: &Net, n: &Node, lim: &Limits) -> Vec<RootMove> {
        self.begin(lim);
        let mut moves = self.root_moves(g, net, n);
        for depth in 1..=lim.depth {
            let mut next = moves.clone();
            for m in next.iter_mut() {
                let v = self.value(g, net, n, m.action, depth - 1, -INF, INF, 0);
                if self.stopped {
                    return moves;
                }
                m.score = v;
                m.depth = depth;
            }
            next.sort_by(|a, b| b.score.cmp(&a.score));
            moves = next;
        }
        moves
    }

    /// The line the table expects from here.
    pub fn line(&self, g: &Game, n: &Node, first: u16, max: usize) -> Vec<u16> {
        let mut out = vec![first];
        let mut p = n.pos;
        p.apply(g, first);
        let mut seen = vec![];
        while out.len() < max && p.phase != Phase::Over {
            let k = p.key();
            if seen.contains(&k) {
                break;
            }
            seen.push(k);
            let Some(e) = self.probe(entry_key(&p)) else { break };
            let mut acts = Actions::new();
            p.actions(g, &mut acts);
            if !acts.as_slice().contains(&e.best) {
                break;
            }
            out.push(e.best);
            p.apply(g, e.best);
        }
        out
    }
}
