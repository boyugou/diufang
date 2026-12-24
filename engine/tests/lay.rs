//! Positions that nobody played: laid out by hand, or read from what a stranger sent.

mod small {
    use diufang_engine::small as engine;
    include!("both/lay.rs");
}

mod large {
    use diufang_engine::large as engine;
    include!("both/lay.rs");
}
