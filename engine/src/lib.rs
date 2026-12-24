pub mod eval;
pub mod pos;
pub mod rules;
pub mod search;
#[cfg(target_arch = "wasm32")]
mod wasm;
#[cfg(not(target_arch = "wasm32"))]
pub mod native;
#[cfg(not(target_arch = "wasm32"))]
pub mod puzzle;

pub use pos::{Pos, Phase};
pub use rules::{Game, Rule};
