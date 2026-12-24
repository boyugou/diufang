//! The engine for boards of more than 64 points, up to fifteen lines by fifteen. The code is the same as
//! for small ones, compiled a second time with wider types.

pub type BB = crate::set::Wide;
pub const MAX_POINTS: usize = 225;
pub const LARGE: bool = true;

pub type Act = u32;
/// Every empty point can be reached from four stones at the most, and in the palace from four more.
pub const MAX_ACTIONS: usize = 1024;

/// Numbers the windows of the evaluation.
pub type WindowId = u16;
pub const MAX_WINDOWS: usize = 13 * 13 + 14 * 14;

/// The bits of an action that name the point where it ends. Seven of them lie where small boards have
/// them, the eighth above all others, so that one reader is enough for the actions of every board.
#[inline(always)]
pub fn at(p: usize) -> Act {
    (p & 127 | (p & 128) << 9) as Act
}
#[inline(always)]
pub fn to_of(a: Act) -> usize {
    (a & 127 | a >> 9 & 128) as usize
}
#[inline(always)]
pub fn from_of(a: Act) -> usize {
    (a >> 7 & 127 | a >> 10 & 128) as usize
}
#[inline(always)]
pub fn mk_move(from: usize, to: usize) -> Act {
    pos::MOVE | ((from & 127) << 7 | (from & 128) << 10) as Act | at(to)
}

#[cfg(target_arch = "wasm32")]
#[path = "../api.rs"]
pub mod api;
#[path = "../eval.rs"]
pub mod eval;
#[cfg(not(target_arch = "wasm32"))]
#[path = "../lab.rs"]
pub mod lab;
#[cfg(not(target_arch = "wasm32"))]
#[path = "../native.rs"]
pub mod native;
#[path = "../pos.rs"]
pub mod pos;
#[cfg(not(target_arch = "wasm32"))]
#[path = "../puzzle.rs"]
pub mod puzzle;
#[path = "../rules.rs"]
pub mod rules;
#[path = "../search.rs"]
pub mod search;
#[cfg(not(target_arch = "wasm32"))]
#[path = "../train.rs"]
pub mod train;
