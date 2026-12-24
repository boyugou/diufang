//! Game state. A turn is one placement or move, followed by any captures it earned;
//! each of those is a separate action by the same side.

use crate::rules::*;

pub const PLACE: u16 = 0;
pub const MOVE: u16 = 1 << 14;
pub const TAKE: u16 = 2 << 14;
pub const KIND: u16 = 3 << 14;
pub const NO_ACTION: u16 = 0xffff;

#[inline(always)]
pub fn to_of(a: u16) -> usize {
    (a & 127) as usize
}
#[inline(always)]
pub fn from_of(a: u16) -> usize {
    ((a >> 7) & 127) as usize
}
#[inline(always)]
pub fn mk_move(from: usize, to: usize) -> u16 {
    MOVE | ((from as u16) << 7) | to as u16
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Phase {
    Place = 0,
    Press = 1,
    Move = 2,
    Over = 3,
}

pub const NONE: u8 = 255;
pub const DRAW: u8 = 2;
pub const UNDECIDED: u8 = 3;

/// Why the game ended.
pub const END_FEW: u8 = 1; // too few stones left to form anything
pub const END_STUCK: u8 = 2;
pub const END_QUIET: u8 = 3;

pub const MAX_ACTIONS: usize = 512;
pub struct Actions {
    pub a: [u16; MAX_ACTIONS],
    pub n: usize,
}
impl Actions {
    #[inline(always)]
    pub fn new() -> Self {
        Actions { a: [0; MAX_ACTIONS], n: 0 }
    }
    #[inline(always)]
    pub fn push(&mut self, x: u16) {
        self.a[self.n] = x;
        self.n += 1;
    }
    #[inline(always)]
    pub fn as_slice(&self) -> &[u16] {
        &self.a[..self.n]
    }
}
impl Default for Actions {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pos {
    pub bb: [BB; 2],
    pub dead: BB,
    pub hash: u64,
    pub hand: [u8; 2],
    pub owed: [u8; 2],
    pub side: u8,
    pub phase: Phase,
    /// captures the side to act still has to make
    pub pending: u8,
    /// the pending removal is of the side's own stone, to unblock the opponent
    pub yielding: bool,
    /// this exchange is held because `first_presser` cannot move, and is to let it out
    pub again: bool,
    pub first_form: u8,
    pub first_presser: u8,
    pub captured_any: bool,
    pub placed: u8,
    pub quiet: u16,
    /// what each side last captured with: up to four pattern ids, or a point
    pub last_used: [[u8; 4]; 2],
    pub winner: u8,
    pub end: u8,
}

/// Why a point cannot be chosen right now.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Refusal {
    None = 0,
    Over = 1,
    Empty = 2,
    /// a stone of the side to act, where an enemy stone is asked for
    Own = 3,
    /// an enemy stone, where one of the side's own is asked for
    Enemy = 4,
    /// stands in a completed shape while loose stones remain
    Formed = 5,
    /// stands in a completed shape, which this rule set never breaks
    FormedAlways = 6,
    /// captured already, but it lies on its point until placing ends
    Dead = 7,
    Occupied = 8,
    /// the first stone belongs on the centre
    Centre = 9,
    Corner = 10,
    /// the stone has nowhere to go
    Blocked = 11,
}

/// What an action did, for display.
#[derive(Clone, Copy, Default, Debug)]
pub struct Effect {
    pub formed: BB,
    pub gain: u8,
    pub surrounded: BB,
    /// a shape was completed but earned nothing because of the repetition rule
    pub barred: bool,
}

#[inline(always)]
const fn zob(i: u64) -> u64 {
    // splitmix64
    let mut z = i.wrapping_mul(0x9E37_79B9_7F4A_7C15).wrapping_add(0x1234_5678_9ABC_DEF1);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}
const fn table() -> [[u64; 4]; MAX_POINTS] {
    let mut t = [[0; 4]; MAX_POINTS];
    let mut p = 0;
    while p < MAX_POINTS {
        let mut s = 1;
        while s < 4 {
            t[p][s] = zob((p * 4 + s) as u64 + 1);
            s += 1;
        }
        p += 1;
    }
    t
}
static ZOBRIST: [[u64; 4]; MAX_POINTS] = table();

/// Receives every change to a point: (phase, point, old state, new state).
/// States: 0 empty, 1 first player, 2 second player, 3 dead marker.
pub trait Watch {
    fn cell(&mut self, phase: Phase, p: usize, old: u8, new: u8);
}
impl Watch for () {
    #[inline(always)]
    fn cell(&mut self, _: Phase, _: usize, _: u8, _: u8) {}
}

impl Pos {
    pub fn new(g: &Game) -> Pos {
        Pos {
            bb: [0, 0],
            dead: 0,
            hash: 0,
            hand: g.rule.hand,
            owed: [0, 0],
            side: 0,
            phase: Phase::Place,
            pending: 0,
            yielding: false,
            again: false,
            first_form: NONE,
            first_presser: NONE,
            captured_any: false,
            placed: 0,
            quiet: 0,
            last_used: [[NONE; 4]; 2],
            winner: UNDECIDED,
            end: 0,
        }
    }

    /// Moves left, both sides together, before the limit on quiet moves ends the game.
    #[inline]
    pub fn patience(&self, g: &Game) -> u32 {
        match g.rule.quiet {
            0 => u32::MAX,
            n => (n as u32 * 2).saturating_sub(self.quiet as u32),
        }
    }

    /// The same for positions that repeat, however many quiet moves lie between them.
    #[inline(always)]
    pub fn key(&self) -> u64 {
        let used = u32::from_le_bytes(self.last_used[0]) as u64 | (u32::from_le_bytes(self.last_used[1]) as u64) << 32;
        let used = if used == u64::MAX { 0 } else { zob(used ^ 0x5A17_0000_0000_0000) };
        let meta = self.side as u64
            | (self.phase as u64) << 1
            | (self.pending as u64) << 3
            | (self.yielding as u64) << 8
            | (self.owed[0] as u64) << 9
            | (self.owed[1] as u64) << 15
            | ((self.first_form & 3) as u64) << 21
            | ((self.first_presser & 3) as u64) << 23
            | (self.captured_any as u64) << 25
            | (self.again as u64) << 26;
        self.hash ^ used ^ zob(meta ^ 0xD1F0_0000_0000_0000)
    }

    #[inline(always)]
    pub fn empty(&self, g: &Game) -> BB {
        g.all & !(self.bb[0] | self.bb[1] | self.dead)
    }

    pub fn cell(&self, p: usize) -> u8 {
        let b = bit(p);
        if self.bb[0] & b != 0 {
            1
        } else if self.bb[1] & b != 0 {
            2
        } else if self.dead & b != 0 {
            3
        } else {
            0
        }
    }

    #[inline(always)]
    fn set<W: Watch>(&mut self, w: &mut W, p: usize, old: u8, new: u8) {
        let b = bit(p);
        match old {
            1 => self.bb[0] ^= b,
            2 => self.bb[1] ^= b,
            3 => self.dead ^= b,
            _ => {}
        }
        match new {
            1 => self.bb[0] ^= b,
            2 => self.bb[1] ^= b,
            3 => self.dead ^= b,
            _ => {}
        }
        self.hash ^= ZOBRIST[p][old as usize] ^ ZOBRIST[p][new as usize];
        w.cell(self.phase, p, old, new);
    }

    /// Enemy stones the side to act may take.
    #[inline]
    pub fn targets(&self, g: &Game) -> BB {
        if self.yielding {
            return self.bb[self.side as usize];
        }
        let foe = self.bb[1 - self.side as usize];
        match g.rule.protect {
            PROTECT_NONE => foe,
            m => {
                let loose = foe & !g.formed(foe);
                if loose != 0 || m == PROTECT_HARD {
                    loose
                } else {
                    foe
                }
            }
        }
    }

    /// Points open for a placement.
    #[inline]
    pub fn open(&self, g: &Game) -> BB {
        let e = self.empty(g);
        if self.placed == 0 && g.rule.center_first != 0 && g.w % 2 == 1 && g.h % 2 == 1 {
            return bit(g.n / 2);
        }
        if g.rule.no_corners != 0 {
            e & !g.corners
        } else {
            e
        }
    }

    pub fn actions(&self, g: &Game, out: &mut Actions) {
        out.n = 0;
        if self.phase == Phase::Over {
            return;
        }
        if self.pending > 0 {
            let mut t = self.targets(g);
            while t != 0 {
                out.push(TAKE | t.trailing_zeros() as u16);
                t &= t - 1;
            }
            return;
        }
        match self.phase {
            Phase::Place => {
                let mut e = self.open(g);
                while e != 0 {
                    out.push(PLACE | e.trailing_zeros() as u16);
                    e &= e - 1;
                }
            }
            Phase::Move => {
                let empty = self.empty(g);
                let mut own = self.bb[self.side as usize];
                while own != 0 {
                    let p = own.trailing_zeros() as usize;
                    own &= own - 1;
                    let mut t = g.reach(p, empty);
                    while t != 0 {
                        out.push(mk_move(p, t.trailing_zeros() as usize));
                        t &= t - 1;
                    }
                }
            }
            _ => {}
        }
    }

    /// Captures that placing on / moving to `to` would earn, honouring the repetition rule.
    #[inline]
    pub fn gain_of(&self, g: &Game, a: u16) -> u8 {
        let s = self.side as usize;
        match a & KIND {
            PLACE if g.rule.place_mode == PLACE_NONE => 0,
            PLACE => g.gain_at(self.bb[s], to_of(a)),
            MOVE => {
                let own = self.bb[s] & !bit(from_of(a));
                if g.rule.repeat == REPEAT_FREE {
                    g.gain_at(own, to_of(a))
                } else {
                    self.shapes(g, own | bit(to_of(a)), to_of(a), from_of(a)).1
                }
            }
            _ => 0,
        }
    }

    /// Visits every shape that the stone arriving on `p` completes: pattern id, and whether
    /// the repetition rule denies it its capture.
    #[inline(always)]
    fn each_shape(&self, g: &Game, own: BB, p: usize, from: usize, mut visit: impl FnMut(u8, bool)) {
        let last = self.last_used[self.side as usize];
        let same_stone = g.rule.repeat == REPEAT_SAME_STONE && from != MAX_POINTS && last[0] == from as u8;
        let same_shape = g.rule.repeat == REPEAT_SAME_SHAPE && self.phase == Phase::Move;
        for &i in g.patterns_at(p) {
            let mask = g.patterns[i as usize].mask;
            if own & mask == mask {
                visit(i, same_stone || (same_shape && last.contains(&i)));
            }
        }
    }

    /// (mask of new shapes, gain, pattern ids, barred)
    fn shapes(&self, g: &Game, own: BB, p: usize, from: usize) -> (BB, u8, [u8; 4], bool) {
        let (mut mask, mut gain, mut used, mut k, mut barred) = (0, 0u8, [NONE; 4], 0, false);
        self.each_shape(g, own, p, from, |i, denied| {
            let pat = &g.patterns[i as usize];
            mask |= pat.mask;
            if denied {
                barred = true;
                return;
            }
            gain += pat.gain;
            if k < 4 {
                used[k] = i;
                k += 1;
            }
        });
        (mask, gain, used, barred)
    }

    /// Shapes the placement or move `a` would complete, as (pattern id, captures it is good
    /// for, whether the repetition rule denies them), for display.
    pub fn completes(&self, g: &Game, a: u16) -> Vec<(u8, u8, bool)> {
        let own = self.bb[self.side as usize];
        let mut out = vec![];
        let (own, from) = match a & KIND {
            PLACE => (own, MAX_POINTS),
            MOVE => (own & !bit(from_of(a)), from_of(a)),
            _ => return out,
        };
        let idle = a & KIND == PLACE && g.rule.place_mode == PLACE_NONE;
        self.each_shape(g, own | bit(to_of(a)), to_of(a), from, |i, barred| {
            out.push((i, if idle { 0 } else { g.patterns[i as usize].gain }, barred));
        });
        out
    }

    /// Why no action can start on `p`, or `Refusal::None` if one can.
    pub fn refusal(&self, g: &Game, p: usize) -> Refusal {
        let (b, s) = (bit(p), self.side as usize);
        let (own, foe) = (self.bb[s] & b != 0, self.bb[1 - s] & b != 0);
        if self.phase == Phase::Over {
            return Refusal::Over;
        }
        if self.phase == Phase::Place && self.pending == 0 {
            return match () {
                _ if self.open(g) & b != 0 => Refusal::None,
                _ if self.dead & b != 0 => Refusal::Dead,
                _ if own || foe => Refusal::Occupied,
                _ if self.placed == 0 && g.rule.center_first != 0 => Refusal::Centre,
                _ => Refusal::Corner,
            };
        }
        if self.dead & b != 0 {
            return Refusal::Dead;
        }
        if !own && !foe {
            return Refusal::Empty;
        }
        if self.pending > 0 && !self.yielding {
            return match () {
                _ if own => Refusal::Own,
                _ if self.targets(g) & b != 0 => Refusal::None,
                _ if g.rule.protect == PROTECT_HARD => Refusal::FormedAlways,
                _ => Refusal::Formed,
            };
        }
        if foe {
            Refusal::Enemy
        } else if self.yielding || g.reach(p, self.empty(g)) != 0 {
            Refusal::None
        } else {
            Refusal::Blocked
        }
    }

    #[inline]
    pub fn apply(&mut self, g: &Game, a: u16) -> Effect {
        self.apply_with(g, a, &mut ())
    }

    pub fn apply_with<W: Watch>(&mut self, g: &Game, a: u16, w: &mut W) -> Effect {
        let s = self.side as usize;
        let o = 1 - s;
        let mut fx = Effect::default();
        match a & KIND {
            PLACE => {
                let p = to_of(a);
                self.set(w, p, 0, s as u8 + 1);
                self.hand[s] -= 1;
                self.placed += 1;
                let (mask, gain, _, _) = self.shapes(g, self.bb[s], p, MAX_POINTS);
                fx.formed = mask;
                fx.gain = if g.rule.place_mode == PLACE_NONE { 0 } else { gain };
                if gain > 0 && self.first_form == NONE {
                    self.first_form = s as u8;
                }
                match g.rule.place_mode {
                    PLACE_REMOVE | PLACE_MARK => {
                        if g.rule.surround != 0 {
                            fx.surrounded = self.surround(g, p, w);
                        }
                        self.pending = gain.min(self.targets(g).count_ones() as u8);
                    }
                    PLACE_COUNT => self.owed[s] += gain,
                    _ => {}
                }
                if self.pending == 0 {
                    self.end_turn(g, w);
                }
            }
            MOVE => {
                let (from, to) = (from_of(a), to_of(a));
                self.set(w, from, s as u8 + 1, 0);
                self.set(w, to, 0, s as u8 + 1);
                let (mask, gain, used, barred) = self.shapes(g, self.bb[s], to, from);
                fx.formed = mask;
                fx.gain = gain;
                fx.barred = barred && gain == 0;
                match g.rule.repeat {
                    REPEAT_SAME_SHAPE if gain > 0 => self.last_used[s] = used,
                    REPEAT_SAME_STONE => {
                        if gain > 0 {
                            self.last_used[s] = [to as u8, NONE, NONE, NONE];
                        } else if self.last_used[s][0] == from as u8 {
                            self.last_used[s][0] = to as u8;
                        }
                    }
                    _ => {}
                }
                self.quiet += 1;
                if g.rule.surround != 0 {
                    fx.surrounded = self.surround(g, to, w);
                    if self.short_of_stones(g, o) {
                        return fx;
                    }
                }
                self.pending = gain.min(self.targets(g).count_ones() as u8);
                // Where formed stones are always safe a shape may take nothing. If that
                // counted, two sides could open and close shapes for ever.
                if self.pending > 0 || fx.surrounded != 0 {
                    self.quiet = 0;
                }
                if self.pending == 0 {
                    self.end_turn(g, w);
                }
            }
            _ => {
                let p = to_of(a);
                self.pending -= 1;
                if self.yielding {
                    self.set(w, p, s as u8 + 1, 0);
                    self.pending = 0;
                    self.yielding = false;
                    if !self.short_of_stones(g, s) {
                        self.side = o as u8;
                        self.check_stuck(g);
                    }
                    return fx;
                }
                let stays = self.phase == Phase::Place && g.rule.place_mode == PLACE_MARK;
                self.set(w, p, o as u8 + 1, if stays { 3 } else { 0 });
                self.captured_any = true;
                if g.rule.repeat == REPEAT_SAME_STONE && self.last_used[o][0] == p as u8 {
                    self.last_used[o] = [NONE; 4];
                }
                if (self.phase == Phase::Move || self.again) && self.short_of_stones(g, o) {
                    return fx;
                }
                if self.pending > 0 && self.targets(g) == 0 {
                    self.pending = 0;
                }
                if self.pending == 0 {
                    self.end_turn(g, w);
                }
            }
        }
        fx
    }

    /// Go-style: enemy groups touching `p` that have no empty point beside them are lifted.
    fn surround<W: Watch>(&mut self, g: &Game, p: usize, w: &mut W) -> BB {
        let o = 1 - self.side as usize;
        let empty = self.empty(g);
        let mut gone = 0;
        let mut seeds = g.orth[p] & self.bb[o];
        while seeds != 0 {
            let mut group = seeds & seeds.wrapping_neg();
            let mut edge = group;
            let mut free = false;
            while edge != 0 {
                let mut next = 0;
                while edge != 0 {
                    let q = edge.trailing_zeros() as usize;
                    edge &= edge - 1;
                    next |= g.orth[q];
                }
                free |= next & empty != 0;
                edge = next & self.bb[o] & !group;
                group |= edge;
            }
            seeds &= !group;
            if !free {
                gone |= group;
            }
        }
        let mut t = gone;
        let stays = self.phase == Phase::Place && g.rule.place_mode == PLACE_MARK;
        while t != 0 {
            let q = t.trailing_zeros() as usize;
            t &= t - 1;
            self.set(w, q, o as u8 + 1, if stays { 3 } else { 0 });
        }
        if gone != 0 {
            self.captured_any = true;
        }
        gone
    }

    fn finish(&mut self, winner: u8, why: u8) {
        self.phase = Phase::Over;
        self.pending = 0;
        self.yielding = false;
        self.again = false;
        self.winner = winner;
        self.end = why;
    }

    fn short_of_stones(&mut self, g: &Game, who: usize) -> bool {
        if (self.bb[who].count_ones() as u8) < g.rule.lose_below {
            self.finish(1 - who as u8, END_FEW);
            return true;
        }
        false
    }

    fn end_turn<W: Watch>(&mut self, g: &Game, w: &mut W) {
        match self.phase {
            Phase::Place => {
                self.side ^= 1;
                if self.hand[self.side as usize] == 0 {
                    self.side ^= 1;
                }
                if self.hand == [0, 0] || self.open(g) == 0 {
                    self.end_placing(g, w);
                }
            }
            Phase::Press => {
                let s = self.side as usize;
                self.owed[s] = 0;
                if s as u8 == self.first_presser && self.owed[1 - s] > 0 {
                    self.start_press(g, 1 - s);
                } else {
                    self.start_moving(g);
                }
            }
            Phase::Move => {
                self.side ^= 1;
                if g.rule.quiet > 0 && self.quiet >= g.rule.quiet as u16 * 2 {
                    let winner = match self.lead(g, 0) {
                        0 => DRAW,
                        ahead => (ahead < 0) as u8,
                    };
                    self.finish(winner, END_QUIET);
                    return;
                }
                self.check_stuck(g);
            }
            Phase::Over => {}
        }
    }

    /// By how many stones `side` would win if the quiet moves ran out now.
    pub fn lead(&self, g: &Game, side: usize) -> i32 {
        let [a, b] = [side, 1 - side].map(|s| match g.rule.quiet_result {
            QUIET_DRAW => 0,
            QUIET_TAKEN => self.bb[s].count_ones() as i32 - g.rule.hand[s] as i32,
            _ => self.bb[s].count_ones() as i32,
        });
        a - b
    }

    fn end_placing<W: Watch>(&mut self, g: &Game, w: &mut W) {
        let mut d = self.dead;
        while d != 0 {
            let p = d.trailing_zeros() as usize;
            d &= d - 1;
            self.set(w, p, 3, 0);
        }
        self.phase = Phase::Press;
        self.hand = [0, 0];
        let one_each = match g.rule.press {
            PRESS_ALWAYS => true,
            PRESS_IF_NONE => !self.captured_any && self.owed == [0, 0],
            _ => false,
        };
        if g.rule.place_mode == PLACE_COUNT {
            let [a, b] = self.owed;
            if g.rule.press_bonus != 0 && (a == 0) != (b == 0) {
                self.owed = if a > 0 { [a + 1, 1] } else { [1, b + 1] };
            } else if a == 0 && b == 0 && one_each {
                self.owed = [1, 1];
            }
        } else {
            self.owed = if one_each { [1, 1] } else { [0, 0] };
        }
        let mut first = match g.rule.press_first {
            0 => 0,
            1 => 1,
            _ if self.first_form != NONE => self.first_form,
            _ => 1,
        };
        self.first_presser = first;
        if self.owed[first as usize] == 0 && self.owed[1 - first as usize] > 0 {
            first = 1 - first;
            self.first_presser = first;
        }
        self.start_press(g, first as usize);
    }

    fn start_press(&mut self, g: &Game, s: usize) {
        self.side = s as u8;
        self.pending = self.owed[s].min(self.targets(g).count_ones() as u8);
        if self.pending == 0 {
            self.end_turn(g, &mut ());
        }
    }

    fn start_moving(&mut self, g: &Game) {
        self.phase = Phase::Move;
        self.quiet = 0;
        self.owed = [0, 0];
        self.side = match g.rule.move_first {
            _ if self.again => self.first_presser,
            0 => 0,
            1 => 1,
            _ => self.first_presser,
        };
        // Placement bookkeeping no longer matters; clear it so equal positions hash equal.
        self.again = false;
        self.first_form = NONE;
        self.first_presser = NONE;
        self.captured_any = false;
        let other = 1 - self.side as usize;
        if self.short_of_stones(g, other) || self.short_of_stones(g, 1 - other) {
            return;
        }
        self.check_stuck(g);
    }

    fn check_stuck(&mut self, g: &Game) {
        if g.can_move(self.bb[self.side as usize], self.empty(g)) {
            return;
        }
        let foe = Pos { side: 1 - self.side, ..*self };
        match g.rule.stuck {
            STUCK_YIELD => {
                self.side ^= 1;
                self.yielding = true;
                self.pending = 1;
            }
            // Where formed stones are always safe there may be nothing to take for anybody.
            STUCK_PRESS if self.targets(g) | foe.targets(g) != 0 => {
                self.phase = Phase::Press;
                self.again = true;
                self.first_presser = self.side;
                self.owed = [1, 1];
                self.start_press(g, self.side as usize);
            }
            _ => self.finish(1 - self.side, END_STUCK),
        }
    }

    /// Side, phase, pending, yielding (1) or again (2), hand×2, owed×2, winner, end, placed, quiet (2 bytes),
    /// stones×2, first presser, last used×8, first form, captured any, then one byte per point.
    pub fn save(&self, g: &Game) -> Vec<u8> {
        let [a, b] = self.stones();
        let mut out = vec![self.side, self.phase as u8, self.pending, self.yielding as u8 + 2 * self.again as u8];
        out.extend([self.hand[0], self.hand[1], self.owed[0], self.owed[1], self.winner, self.end, self.placed]);
        out.extend(self.quiet.to_le_bytes());
        out.extend([a as u8, b as u8, self.first_presser]);
        out.extend(self.last_used.concat());
        out.extend([self.first_form, self.captured_any as u8]);
        out.extend((0..g.n).map(|p| self.cell(p)));
        out
    }

    /// Restores a position written by `save`, or `None` if the bytes are not one: saved games
    /// come back from outside, perhaps from another version or another rule set.
    pub fn load(g: &Game, b: &[u8]) -> Option<Pos> {
        if b.len() != 26 + g.n || b[0] > 1 || b[1] > 3 || b[3] > 2 || b[8] > UNDECIDED {
            return None;
        }
        // The mark in b[3] belongs to one phase, and a side is taken from b[15] and b[24] later on.
        let phase = |x: Phase| b[1] == x as u8;
        let marked = match b[3] {
            0 => true,
            1 => phase(Phase::Move) && b[2] > 0,
            _ => phase(Phase::Press),
        };
        let pressed = !phase(Phase::Press) || b[2] == 0 || b[15] < 2;
        if !marked || !pressed || !(b[24] < 2 || b[24] == NONE) {
            return None;
        }
        let mut p = Pos::new(g);
        for (q, &c) in b[26..].iter().enumerate() {
            match c {
                0 => {}
                1 => p.bb[0] |= bit(q),
                2 => p.bb[1] |= bit(q),
                3 => p.dead |= bit(q),
                _ => return None,
            }
        }
        if p.stones() != [b[13] as u32, b[14] as u32] {
            return None;
        }
        p.hash = (0..g.n).fold(0, |h, q| h ^ ZOBRIST[q][p.cell(q) as usize]);
        p.side = b[0];
        p.phase = [Phase::Place, Phase::Press, Phase::Move, Phase::Over][b[1] as usize];
        p.pending = b[2];
        p.yielding = b[3] == 1;
        p.again = b[3] == 2;
        p.hand = [b[4], b[5]];
        p.owed = [b[6], b[7]];
        p.winner = b[8];
        p.end = b[9];
        p.placed = b[10];
        p.quiet = u16::from_le_bytes([b[11], b[12]]);
        p.first_presser = b[15];
        p.last_used = [[b[16], b[17], b[18], b[19]], [b[20], b[21], b[22], b[23]]];
        p.first_form = b[24];
        p.captured_any = b[25] != 0;
        Some(p)
    }

    pub fn stones(&self) -> [u32; 2] {
        [self.bb[0].count_ones(), self.bb[1].count_ones()]
    }
}
