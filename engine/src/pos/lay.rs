//! Positions laid out by hand: somebody puts the stones down and says whose turn it is, and the
//! rules say how the game goes on from there.

use super::*;

/// Why no game can go on from what was laid out.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Flaw {
    /// no stone lies on the board
    Bare = 1,
    /// a side has more stones than the rule set gives it
    Many = 2,
    /// a side has too few stones left and has lost already
    Few = 3,
    /// a side has nowhere to move on its turn and has lost already
    Stuck = 4,
}

impl Pos {
    /// The position with these stones on the board, `hand` still to be placed and `side` to go on.
    /// Cells: 0 empty, 1 and 2 stones of the first and the second player, 3 and 4 dead ones of
    /// theirs. Whatever else play leaves behind is worked out from the board as far as it tells.
    /// If it cannot be, says why, and which side that is about.
    pub fn lay(g: &Game, cells: &[u8], hand: [u8; 2], side: u8) -> Result<Pos, (Flaw, u8)> {
        let placing = hand != [0, 0];
        let mut p = Pos { hand, side, ..Pos::new(g) };
        let mut dead = [BB::NONE; 2];
        for (q, &c) in cells.iter().enumerate().take(g.n) {
            match c {
                1 | 2 => p.bb[c as usize - 1] |= bit(q),
                3 | 4 => dead[c as usize - 3] |= bit(q),
                _ => {}
            }
        }
        // Dead stones are lifted when the last one has been placed.
        if placing {
            p.dead = dead[0] | dead[1];
        }
        p.hash = (0..g.n).fold(0, |h, q| h ^ ZOBRIST[q][p.cell(q) as usize]);
        if !(p.bb[0] | p.bb[1] | dead[0] | dead[1]).any() {
            return Err((Flaw::Bare, side));
        }
        for s in 0..2 {
            if (p.bb[s] | dead[s]).len() + hand[s] as u32 > g.rule.hand[s] as u32 {
                return Err((Flaw::Many, s as u8));
            }
        }

        p.placed = g.rule.hand[0] + g.rule.hand[1] - hand[0] - hand[1];
        let live = (p.bb[0] | p.bb[1]).len();
        p.captured_any = matches!(g.rule.place_mode, PLACE_REMOVE | PLACE_MARK) && live < p.placed as u32;
        if g.rule.place_mode == PLACE_COUNT {
            // Nothing leaves the board before it is settled, so every shape that was made still stands.
            p.owed = p.bb.map(|own| {
                let made = g.patterns.iter().filter(|x| own & x.mask == x.mask);
                made.fold(0, |sum: u8, x| sum.saturating_add(x.gain))
            });
        }
        if placing {
            // If both have a shape, the board does not say whose came first.
            p.first_form = match p.bb.map(|own| g.formed(own).any()) {
                [true, _] => 0,
                [_, true] => 1,
                _ => NONE,
            };
            if hand[side as usize] == 0 {
                p.side ^= 1;
            }
            if !p.open(g).any() {
                p.end_placing(g, &mut ());
            }
        } else if !p.empty(g).any() {
            // Nobody has room to move before the exchange. Where the first shape decides who
            // begins it, that is for whoever laid this out to say.
            p.first_form = side;
            p.end_placing(g, &mut ());
        } else {
            // As after an exchange that was held to let `side` out.
            p.again = true;
            p.first_presser = side;
            p.start_moving(g);
        }
        match p.phase {
            Phase::Over => Err((if p.end == END_FEW { Flaw::Few } else { Flaw::Stuck }, 1 - p.winner)),
            _ => Ok(p),
        }
    }
}
