//! The game behind the exports of `wasm.rs`, which say what each of these does.
#![allow(static_mut_refs)]

use super::eval::{Net, Node};
use super::pos::*;
use super::rules::*;
use super::search::*;
use super::Act;
use crate::set::Set;
use crate::wasm::{clock, report, Out, BITS, IO, RAW};

static mut GAME: Option<Game> = None;
static mut POS: Option<Pos> = None;
static mut NET: Option<Net> = None;
static mut SEARCH: Option<Searcher> = None;
static mut PATH: Vec<u64> = Vec::new();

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

unsafe fn start(p: Pos) {
    POS = Some(p);
    PATH.clear();
}

pub unsafe fn set_rule(r: Rule) {
    let g = Game::new(r);
    start(Pos::new(&g));
    GAME = Some(g);
    NET = None;
}

pub unsafe fn forget() {
    GAME = None;
    POS = None;
    NET = None;
    SEARCH = None;
}

pub unsafe fn reset() {
    start(Pos::new(g!()));
}

unsafe fn put_actions(list: &[Act]) -> u32 {
    let mut o = Out(0);
    for &a in list {
        o.bytes(&(a as u32).to_le_bytes());
    }
    list.len() as u32
}

pub unsafe fn actions() -> u32 {
    let mut a = Actions::new();
    p!().actions(g!(), &mut a);
    put_actions(a.as_slice())
}

pub unsafe fn apply(a: u32) -> u32 {
    let mut l = Actions::new();
    p!().actions(g!(), &mut l);
    let Some(&a) = l.as_slice().iter().find(|&&x| x as u32 == a) else { return 0 };
    if p!().phase == Phase::Move && p!().pending == 0 {
        PATH.push(p!().key());
    } else {
        PATH.clear();
    }
    let made = p!().completes(g!(), a);
    let fx = p!().apply(g!(), a);
    let mut o = Out(0);
    o.bytes(&fx.formed.bytes());
    o.bytes(&fx.surrounded.bytes());
    o.bytes(&[fx.gain, fx.barred as u8, made.len() as u8]);
    for (i, gain, barred) in made {
        let pat = &g!().patterns[i as usize];
        o.bytes(&[pat.shape as u8, gain, barred as u8]);
        o.bytes(&pat.mask.bytes());
    }
    1
}

pub unsafe fn gain(a: u32) -> u32 {
    p!().gain_of(g!(), a as Act) as u32
}

pub unsafe fn view() -> u32 {
    let mut o = Out(0);
    o.bytes(&p!().save(g!()));
    o.0 as u32
}

pub unsafe fn load(len: u32) -> u32 {
    let Some(p) = IO.get(..len as usize).and_then(|b| Pos::load(g!(), b)) else { return 0 };
    start(p);
    1
}

pub unsafe fn lay() -> u32 {
    match Pos::lay(g!(), &IO[3..3 + g!().n], [IO[1], IO[2]], IO[0] & 1) {
        Ok(p) => {
            start(p);
            0
        }
        Err((why, side)) => why as u32 | (side as u32) << 8,
    }
}

pub unsafe fn formed(side: u32) {
    Out(0).bytes(&g!().formed(p!().bb[side as usize]).bytes());
}

pub unsafe fn lead() -> i32 {
    p!().lead(g!(), 0)
}

pub unsafe fn reason(p: u32) -> u32 {
    p!().refusal(g!(), p as usize) as u32
}

// ---- engine ----

pub unsafe fn net_ready() -> u32 {
    let net = Net::unpack(g!(), &RAW);
    RAW = Vec::new();
    let fits = net.is_some();
    NET = Some(net.unwrap_or_else(|| Net::crafted(g!())));
    fits as u32
}

pub unsafe fn search_init(bits: u32) {
    BITS = bits;
    SEARCH = Some(Searcher::new(bits, clock));
}
pub unsafe fn search_clear() {
    if let Some(s) = SEARCH.as_mut() {
        s.clear();
    }
}

unsafe fn ready() -> (&'static Game, &'static Net, &'static mut Searcher, Node) {
    let s = SEARCH.get_or_insert_with(|| Searcher::new(BITS, clock));
    s.path.clear();
    s.path.extend_from_slice(&PATH);
    (g!(), NET.as_ref().unwrap(), s, Node::new(g!(), *p!()))
}

unsafe fn put_moves(m: &[RootMove]) -> u32 {
    let mut o = Out(0);
    for x in m {
        o.bytes(&(x.action as u32).to_le_bytes());
        o.bytes(&(x.score as i16).to_le_bytes());
        o.bytes(&(x.depth as i16).to_le_bytes());
    }
    m.len() as u32
}

pub unsafe fn think(depth: i32, nodes: f64, ms: f64) -> u32 {
    let (g, net, s, n) = ready();
    let lim = Limits { depth, nodes: nodes as u64, deadline: clock() + ms };
    let m = s.think(g, net, &n, &lim, |m, nodes| report(m[0].depth, m[0].score, nodes as f64, m[0].action as i32));
    put_moves(&m)
}

pub unsafe fn begin(ms: f64) {
    let (_, _, s, _) = ready();
    s.begin(&Limits { depth: 99, nodes: u64::MAX, deadline: clock() + ms });
}
pub unsafe fn value(a: u32, depth: i32, alpha: i32, beta: i32) -> i32 {
    let (g, net, s, n) = ready();
    let v = s.value(g, net, &n, a as Act, depth, alpha, beta, 0);
    if s.stopped {
        -32768
    } else {
        v
    }
}
pub unsafe fn nodes() -> f64 {
    SEARCH.as_ref().map_or(0.0, |s| s.nodes as f64)
}
pub unsafe fn line(first: u32, max: u32) -> u32 {
    let (g, _, s, n) = ready();
    put_actions(&s.line(g, &n, first as Act, max as usize))
}
