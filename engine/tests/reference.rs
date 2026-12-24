//! A second, deliberately naive implementation of the rules, written from the rule
//! descriptions with coordinates and lists instead of bitboards. Random games are
//! played on both engines at once and must agree after every action.

mod small {
    use diufang_engine::small as engine;
    const GAMES: usize = 400;
    const LINES: usize = 8;
    include!("both/reference.rs");
}

mod large {
    use diufang_engine::large as engine;
    const GAMES: usize = 100;
    const LINES: usize = 15;
    include!("both/reference.rs");
}
