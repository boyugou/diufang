//! Speed tests, matches and puzzles, see `lab.rs`.

use diufang_engine::{large, small, tools};

fn main() {
    let id = std::env::args().nth(2);
    if id.is_some_and(|id| tools::preset(&id).points() > small::MAX_POINTS) {
        large::lab::main()
    } else {
        small::lab::main()
    }
}
