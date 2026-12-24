//! What the lab tools need, whatever the size of the board: the rule sets, clocks and chance.

use crate::rule::Rule;
use std::sync::OnceLock;
use std::time::Instant;

#[derive(serde::Deserialize)]
pub struct Preset {
    pub id: String,
    pub engine: Rule,
}

pub fn presets() -> Vec<Preset> {
    let path = std::env::var("DIUFANG_RULES").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../rules/presets.json").into());
    serde_json::from_str(&std::fs::read_to_string(path).expect("presets.json")).expect("valid presets")
}

pub fn preset(id: &str) -> Rule {
    presets().into_iter().find(|p| p.id == id).unwrap_or_else(|| panic!("no rule set called {id}")).engine
}

pub fn clock() -> f64 {
    static T: OnceLock<Instant> = OnceLock::new();
    T.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
}

#[repr(C)]
struct Timespec {
    sec: i64,
    nsec: i64,
}
extern "C" {
    fn clock_gettime(id: i32, out: *mut Timespec) -> i32;
}

/// Milliseconds of processor time this thread has used. Matches budget moves with it, so
/// that whatever else the machine is doing takes no time away from either side.
pub fn cpu_clock() -> f64 {
    const THREAD: i32 = if cfg!(target_os = "macos") { 16 } else { 3 };
    let mut t = Timespec { sec: 0, nsec: 0 };
    // SAFETY: a libc call that fills `t`.
    unsafe { clock_gettime(THREAD, &mut t) };
    t.sec as f64 * 1000.0 + t.nsec as f64 / 1e6
}

#[derive(Clone)]
pub struct Rng(pub u64);
impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    pub fn below(&mut self, n: usize) -> usize {
        ((self.next() >> 32) * n as u64 >> 32) as usize
    }
    pub fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
}

pub fn elo(score: f64) -> f64 {
    let s = score.clamp(0.001, 0.999);
    -400.0 * (1.0 / s - 1.0).log10()
}
