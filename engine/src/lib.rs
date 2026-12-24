//! Rules, search and self-play for Diufang and the wider fangqi family.
//!
//! Whatever depends on the size of the board is compiled twice, as `small` for up to 64 points and as
//! `large` for up to fifteen lines by fifteen. Both are the same code with other types: see their `mod.rs`.
#![allow(clippy::duplicate_mod)]

pub mod large;
pub mod rule;
pub mod set;
pub mod small;
#[cfg(not(target_arch = "wasm32"))]
pub mod tools;
#[cfg(target_arch = "wasm32")]
mod wasm;
