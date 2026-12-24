//! The engine for boards of up to 64 points, which are all that ever had a name but one. A set of
//! points is one machine word here, which is as fast as it gets.

pub type BB = u64;
pub const MAX_POINTS: usize = 64;
pub const LARGE: bool = false;

pub type Act = u16;
pub const MAX_ACTIONS: usize = 512;

/// Numbers the windows of the evaluation.
pub type WindowId = u8;
pub const MAX_WINDOWS: usize = 104;

/// The bits of an action that name the point where it ends.
#[inline(always)]
pub fn at(p: usize) -> Act {
    p as Act
}
#[inline(always)]
pub fn to_of(a: Act) -> usize {
    (a & 127) as usize
}
#[inline(always)]
pub fn from_of(a: Act) -> usize {
    ((a >> 7) & 127) as usize
}
#[inline(always)]
pub fn mk_move(from: usize, to: usize) -> Act {
    pos::MOVE | ((from as Act) << 7) | to as Act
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
