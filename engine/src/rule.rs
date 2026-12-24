//! A rule set is plain data. Every regional variant runs through the same code.

pub const RULE_BYTES: usize = 40;
/// Lines each way, at the most.
pub const MAX_LINES: usize = 15;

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
    pub fn points(&self) -> usize {
        self.cols as usize * self.rows as usize
    }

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
