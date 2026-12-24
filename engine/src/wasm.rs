//! Plain C-style exports. Data passes through one shared buffer, so no binding
//! generator is needed. The module is single threaded; each worker has its own copy.
#![allow(static_mut_refs)]

use crate::eval::{Net, Node};
use crate::pos::*;
use crate::rules::*;
use crate::search::*;

#[link(wasm_import_module = "env")]
extern "C" {
    fn now() -> f64;
    /// depth, score, nodes, best action
    fn report(depth: i32, score: i32, nodes: f64, best: i32);
}
fn clock() -> f64 {
    unsafe { now() }
}

const BUF: usize = 1 << 16;
static mut IO: [u8; BUF] = [0; BUF];
static mut GAME: Option<Game> = None;
static mut POS: Option<Pos> = None;
static mut NET: Option<Net> = None;
static mut SEARCH: Option<Searcher> = None;
static mut PATH: Vec<u64> = Vec::new();
static mut RAW: Vec<u8> = Vec::new();

macro_rules! g {
    () => {
        GAME.as_ref().unwrap()
    };
}
macro_rules! p {
    () => {
        POS.as_mut().unwrap()
    };
}

struct Out(usize);
impl Out {
    unsafe fn bytes(&mut self, b: &[u8]) {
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
        let r = Rule::from_bytes(&IO[..RULE_BYTES]);
        let g = Game::new(r);
        POS = Some(Pos::new(&g));
        GAME = Some(g);
        NET = None;
        PATH.clear();
    }
}

#[no_mangle]
pub extern "C" fn reset() {
    unsafe {
        POS = Some(Pos::new(g!()));
        PATH.clear();
    }
}

/// Writes legal actions as u16 and returns how many.
#[no_mangle]
pub extern "C" fn actions() -> u32 {
    unsafe {
        let mut a = Actions::new();
        p!().actions(g!(), &mut a);
        for (i, x) in a.as_slice().iter().enumerate() {
            IO[i * 2..i * 2 + 2].copy_from_slice(&x.to_le_bytes());
        }
        a.n as u32
    }
}

/// Plays an action. Returns 0 if it is not legal; otherwise writes
/// formed (8 bytes), surrounded (8 bytes), gain, barred, the number of completed shapes,
/// and for each of them its kind, gain, barred and points (8 bytes).
#[no_mangle]
pub extern "C" fn apply(a: u32) -> u32 {
    unsafe {
        let a = a as u16;
        let mut l = Actions::new();
        p!().actions(g!(), &mut l);
        if !l.as_slice().contains(&a) {
            return 0;
        }
        if p!().phase == Phase::Move && p!().pending == 0 {
            PATH.push(p!().key());
        } else {
            PATH.clear();
        }
        let made = p!().completes(g!(), a);
        let fx = p!().apply(g!(), a);
        let mut o = Out(0);
        o.bytes(&fx.formed.to_le_bytes());
        o.bytes(&fx.surrounded.to_le_bytes());
        o.bytes(&[fx.gain, fx.barred as u8, made.len() as u8]);
        for (i, gain, barred) in made {
            let pat = &g!().patterns[i as usize];
            o.bytes(&[pat.shape as u8, gain, barred as u8]);
            o.bytes(&pat.mask.to_le_bytes());
        }
        1
    }
}

#[no_mangle]
pub extern "C" fn gain(a: u32) -> u32 {
    unsafe { p!().gain_of(g!(), a as u16) as u32 }
}

/// Writes the position (see `Pos::save`) and returns its length.
#[no_mangle]
pub extern "C" fn view() -> u32 {
    unsafe {
        let mut o = Out(0);
        o.bytes(&p!().save(g!()));
        o.0 as u32
    }
}

/// Restores a position of `len` bytes written by `view`. Returns 0 and changes nothing if
/// the bytes are not a position of the current rule set.
#[no_mangle]
pub extern "C" fn load(len: u32) -> u32 {
    unsafe {
        let Some(p) = IO.get(..len as usize).and_then(|b| Pos::load(g!(), b)) else { return 0 };
        POS = Some(p);
        PATH.clear();
        1
    }
}

/// Stones of one side standing in completed shapes.
#[no_mangle]
pub extern "C" fn formed(side: u32) -> u64 {
    unsafe { g!().formed(p!().bb[side as usize]) }
}

/// By how many stones the first player would win if the quiet moves ran out now.
#[no_mangle]
pub extern "C" fn lead() -> i32 {
    unsafe { p!().lead(g!(), 0) }
}

/// Why no action can start on a point, as a `Refusal`; 0 if one can.
#[no_mangle]
pub extern "C" fn reason(p: u32) -> u32 {
    unsafe { p!().refusal(g!(), p as usize) as u32 }
}

// ---- engine ----

/// Space for `len` bytes of a packed network (see `Net::pack`); fill it, then call `net_ready`.
#[no_mangle]
pub extern "C" fn net_space(len: u32) -> *mut u8 {
    unsafe {
        RAW = vec![0; len as usize];
        RAW.as_mut_ptr()
    }
}

/// Returns 1 if the weights fit the current rule set; otherwise the hand-written ones are used.
#[no_mangle]
pub extern "C" fn net_ready() -> u32 {
    unsafe {
        let net = Net::unpack(g!(), &RAW);
        RAW = Vec::new();
        let fits = net.is_some();
        NET = Some(net.unwrap_or_else(|| Net::crafted(g!())));
        fits as u32
    }
}

#[no_mangle]
pub extern "C" fn search_init(tt_bits: u32) {
    unsafe { SEARCH = Some(Searcher::new(tt_bits, clock)) }
}
#[no_mangle]
pub extern "C" fn search_clear() {
    unsafe { SEARCH.as_mut().unwrap().clear() }
}

unsafe fn ready() -> (&'static Game, &'static Net, &'static mut Searcher, Node) {
    let s = SEARCH.as_mut().unwrap();
    s.path.clear();
    s.path.extend_from_slice(&PATH);
    (g!(), NET.as_ref().unwrap(), s, Node::new(g!(), *p!()))
}

unsafe fn put_moves(m: &[RootMove]) -> u32 {
    let mut o = Out(0);
    for x in m {
        o.bytes(&x.action.to_le_bytes());
        o.bytes(&(x.score as i16).to_le_bytes());
        o.bytes(&(x.depth as i16).to_le_bytes());
    }
    m.len() as u32
}

/// Best move first; six bytes each: action, score, depth.
#[no_mangle]
pub extern "C" fn think(depth: i32, nodes: f64, ms: f64) -> u32 {
    unsafe {
        let (g, net, s, n) = ready();
        let lim = Limits { depth, nodes: nodes as u64, deadline: clock() + ms };
        let m = s.think(g, net, &n, &lim, |m, nodes| report(m[0].depth, m[0].score, nodes as f64, m[0].action as i32));
        put_moves(&m)
    }
}

/// Every move with an exact score at a shared depth.
#[no_mangle]
pub extern "C" fn rank(depth: i32, nodes: f64, ms: f64) -> u32 {
    unsafe {
        let (g, net, s, n) = ready();
        let lim = Limits { depth, nodes: nodes as u64, deadline: clock() + ms };
        let m = s.rank(g, net, &n, &lim);
        put_moves(&m)
    }
}

/// Prepares for a run of `value` calls that share one deadline.
#[no_mangle]
pub extern "C" fn begin(ms: f64) {
    unsafe {
        let (_, _, s, _) = ready();
        s.begin(&Limits { depth: 99, nodes: u64::MAX, deadline: clock() + ms });
    }
}
/// Score of one root action, or -32768 if time ran out.
#[no_mangle]
pub extern "C" fn value(a: u32, depth: i32, alpha: i32, beta: i32) -> i32 {
    unsafe {
        let (g, net, s, n) = ready();
        let v = s.value(g, net, &n, a as u16, depth, alpha, beta, 0);
        if s.stopped {
            -32768
        } else {
            v
        }
    }
}
#[no_mangle]
pub extern "C" fn nodes() -> f64 {
    unsafe { SEARCH.as_ref().unwrap().nodes as f64 }
}
/// Expected continuation after `first`; writes u16 actions.
#[no_mangle]
pub extern "C" fn line(first: u32, max: u32) -> u32 {
    unsafe {
        let (g, _, s, n) = ready();
        let l = s.line(g, &n, first as u16, max as usize);
        for (i, x) in l.iter().enumerate() {
            IO[i * 2..i * 2 + 2].copy_from_slice(&x.to_le_bytes());
        }
        l.len() as u32
    }
}
