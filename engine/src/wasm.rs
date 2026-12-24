//! Plain C-style exports. Data passes through one shared buffer, so no binding generator is needed.
//! The module is single threaded; each worker has its own copy. It holds one game at a time, and
//! `api.rs` does the work, once for small boards and once for large ones.
#![allow(static_mut_refs)]

use crate::rule::*;
use crate::{large, small};

#[link(wasm_import_module = "env")]
extern "C" {
    fn now() -> f64;
    /// depth, score, nodes, best action
    pub fn report(depth: i32, score: i32, nodes: f64, best: i32);
}
pub fn clock() -> f64 {
    unsafe { now() }
}

const BUF: usize = 1 << 16;
pub static mut IO: [u8; BUF] = [0; BUF];
/// A packed network on its way in.
pub static mut RAW: Vec<u8> = Vec::new();
/// How large the memory of the search is, as a power of two.
pub static mut BITS: u32 = 16;
/// Whether the game is on a large board.
static mut WIDE: bool = false;

pub struct Out(pub usize);
impl Out {
    pub unsafe fn bytes(&mut self, b: &[u8]) {
        IO[self.0..self.0 + b.len()].copy_from_slice(b);
        self.0 += b.len();
    }
}

#[no_mangle]
pub extern "C" fn buffer() -> *mut u8 {
    unsafe { IO.as_mut_ptr() }
}

/// Reads a rule set from the buffer and starts a fresh game.
#[no_mangle]
pub extern "C" fn set_rule() {
    unsafe {
        let rule = Rule::from_bytes(&IO[..RULE_BYTES]);
        let wide = rule.points() > small::MAX_POINTS;
        if wide != WIDE {
            // The memory of the search goes to the other one.
            if wide {
                small::api::forget()
            } else {
                large::api::forget()
            }
            WIDE = wide;
        }
        if wide {
            large::api::set_rule(rule)
        } else {
            small::api::set_rule(rule)
        }
    }
}

/// Space for `len` bytes of a packed network (see `Net::pack`); fill it, then call `net_ready`.
#[no_mangle]
pub extern "C" fn net_space(len: u32) -> *mut u8 {
    unsafe {
        RAW = vec![0; len as usize];
        RAW.as_mut_ptr()
    }
}

macro_rules! either {
    ($($(#[$doc:meta])* fn $f:ident($($x:ident: $t:ty),*) $(-> $r:ty)?;)*) => {$(
        $(#[$doc])*
        #[no_mangle]
        pub extern "C" fn $f($($x: $t),*) $(-> $r)? {
            unsafe {
                if WIDE {
                    large::api::$f($($x),*)
                } else {
                    small::api::$f($($x),*)
                }
            }
        }
    )*};
}

// Actions are written as u32, points as the 32 bytes of a set.
either! {
    fn reset();
    /// Writes legal actions and returns how many.
    fn actions() -> u32;
    /// Plays an action. Returns 0 if it is not legal; otherwise writes formed (points), surrounded (points),
    /// gain, barred, the number of completed shapes, and for each of them its kind, gain, barred and points.
    fn apply(a: u32) -> u32;
    fn gain(a: u32) -> u32;
    /// Writes the position (see `Pos::save`) and returns its length.
    fn view() -> u32;
    /// Restores a position of `len` bytes written by `view`. Returns 0 and changes nothing if
    /// the bytes are not a position of the current rule set.
    fn load(len: u32) -> u32;
    /// Begins from a position laid out by hand (see `Pos::lay`): the buffer holds the side to go on,
    /// both hands and the points. Returns 0, or changes nothing and returns the `Flaw`, with the side
    /// it is about eight bits higher.
    fn lay() -> u32;
    /// Writes the stones of one side standing in completed shapes.
    fn formed(side: u32);
    /// By how many stones the first player would win if the quiet moves ran out now.
    fn lead() -> i32;
    /// Why no action can start on a point, as a `Refusal`; 0 if one can.
    fn reason(p: u32) -> u32;

    /// Returns 1 if the weights fit the current rule set; otherwise the hand-written ones are used.
    fn net_ready() -> u32;
    fn search_init(bits: u32);
    fn search_clear();
    /// Best move first; eight bytes each: action, score, depth.
    fn think(depth: i32, nodes: f64, ms: f64) -> u32;
    /// Prepares for a run of `value` calls that share one deadline.
    fn begin(ms: f64);
    /// Score of one root action, or -32768 if time ran out.
    fn value(a: u32, depth: i32, alpha: i32, beta: i32) -> i32;
    fn nodes() -> f64;
    /// Expected continuation after `first`; writes actions.
    fn line(first: u32, max: u32) -> u32;
}
