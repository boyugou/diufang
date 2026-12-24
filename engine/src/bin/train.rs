//! Trains the network of a rule set, see `train.rs`.

use diufang_engine::{large, small, tools};

fn main() {
    let id = std::env::args().nth(1);
    if id.is_some_and(|id| tools::preset(&id).points() > small::MAX_POINTS) {
        large::train::main()
    } else {
        small::train::main()
    }
}
