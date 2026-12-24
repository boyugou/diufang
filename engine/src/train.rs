//! Self-play training for one rule set.
//!
//!   train <rule> <minutes> <out.bin> [start.bin]
//!
//! Each generation the current network plays thousands of fast games against itself. The
//! positions of the games are stored with a target that blends the result with the search's
//! own opinion. So are positions the search evaluated on the way, labelled by a search of
//! their own: most of them follow a bad move, and a network that only ever saw good games
//! would misjudge exactly those. The tables are fitted by logistic regression (AdaGrad).
//! A generation replaces the champion only by beating it.
//!
//! THREADS and NODES (per search, default 800) can be set in the environment.

use super::eval::*;
use super::native::*;
use super::pos::*;
use super::rules::*;
use super::search::*;
use super::{BB, LARGE};
use crate::set::Set;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

#[derive(Clone, Copy)]
struct Rec {
    bb: [BB; 2],
    dead: BB,
    side: u8,
    phase: Phase,
    placed: u8,
    quiet: u8,
    target: f32,
}

impl Rec {
    fn new(p: &Pos, target: f32) -> Rec {
        Rec { bb: p.bb, dead: p.dead, side: p.side, phase: p.phase, placed: p.placed, quiet: p.quiet.min(255) as u8, target }
    }
}

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

fn env<T: std::str::FromStr>(name: &str, default: T) -> T {
    std::env::var(name).ok().and_then(|s| s.parse().ok()).unwrap_or(default)
}

fn threads() -> usize {
    env("THREADS", std::thread::available_parallelism().map_or(4, |n| n.get()))
}

/// Results (first player, second player, draws) and total length in actions.
type Stats = [usize; 4];

/// Positions gathered in one generation. On a large board each of them has several times as many windows,
/// and those share fewer tables.
const HARVEST: usize = if LARGE { 200_000 } else { 1_000_000 };
/// Generations to learn from.
const KEEP: usize = 12;
/// How much of a game position's target is the result; the rest is the search's opinion.
const RESULT: f32 = 0.5;
/// Step sizes while placing and while moving. The signal is weak while stones are still
/// being placed, and larger steps would only fit its noise.
const STEP: [f32; 2] = [1.0, 3.0];

fn self_play(g: &Game, net: &Net, until: f64, nodes: u64, seed: u64) -> (Vec<Rec>, Stats) {
    let all = Mutex::new((Vec::new(), [0usize; 4]));
    let gathered = AtomicUsize::new(0);
    std::thread::scope(|sc| {
        for t in 0..threads() {
            let (all, gathered) = (&all, &gathered);
            sc.spawn(move || {
                let mut rng = Rng(seed * 1000 + t as u64);
                let mut s = Searcher::new(14, clock);
                let mut out: Vec<Rec> = Vec::new();
                let mut stat = [0usize; 4];
                while clock() < until && gathered.load(Relaxed) < HARVEST {
                    let before = out.len();
                    play_out(g, net, nodes, &mut rng, &mut s, &mut out, &mut stat);
                    gathered.fetch_add(out.len() - before, Relaxed);
                }
                let mut a = all.lock().unwrap();
                a.0.append(&mut out);
                for i in 0..4 {
                    a.1[i] += stat[i];
                }
            });
        }
    });
    all.into_inner().unwrap()
}

/// One game, with everything worth learning from it.
fn play_out(g: &Game, net: &Net, nodes: u64, rng: &mut Rng, s: &mut Searcher, out: &mut Vec<Rec>, stat: &mut Stats) {
    let lim = || Limits { depth: 40, nodes, deadline: f64::MAX };
    s.clear();
    let mut p = Pos::new(g);
    let mut path: Vec<u64> = vec![];
    // positions of the game with the search's opinion of them
    let mut game: Vec<(Rec, f32)> = vec![];
    let opening = rng.below(9);
    let mut plies = 0;
    let mut result = None;
    while p.phase != Phase::Over {
        plies += 1;
        if plies <= opening {
            p.apply(g, random_action(&p, g, rng));
            continue;
        }
        s.path.clear();
        s.path.extend_from_slice(&path);
        s.sample = nodes * 7 / 8 + 1; // about one leaf from each search
        let m = s.think(g, net, &Node::new(g, p), &lim(), |_, _| {});
        s.sample = 0;
        let (mut a, score) = (m[0].action, m[0].score);
        for q in std::mem::take(&mut s.samples) {
            s.path.clear();
            let m = s.think(g, net, &Node::new(g, q), &lim(), |_, _| {});
            if m.len() > 1 {
                out.push(Rec::new(&q, sigmoid(m[0].score as f32 / SCALE)));
            }
        }
        if m.len() > 1 && score.abs() > WON {
            result = Some(if score > 0 { p.side } else { 1 - p.side });
            break;
        }
        if p.pending == 0 && m.len() > 1 {
            game.push((Rec::new(&p, 0.0), sigmoid(score as f32 / SCALE)));
        }
        if rng.below(100) < 5 {
            a = m[rng.below(m.len().min(6))].action;
        }
        if p.phase == Phase::Move && p.pending == 0 {
            path.push(p.key());
        }
        if p.pending > 0 {
            path.clear();
        }
        p.apply(g, a);
    }
    let w = result.unwrap_or(p.winner);
    stat[w as usize] += 1;
    stat[3] += plies;
    for (mut r, q) in game {
        let z = if w == DRAW { 0.5 } else { (w == r.side) as u8 as f32 };
        r.target = RESULT * z + (1.0 - RESULT) * q;
        out.push(r);
    }
}

/// f32 weights shared between threads without locks; lost updates are harmless.
struct Shared(Vec<AtomicU32>);
impl Shared {
    fn new(n: usize, v: f32) -> Shared {
        Shared((0..n).map(|_| AtomicU32::new(v.to_bits())).collect())
    }
    #[inline(always)]
    fn get(&self, i: usize) -> f32 {
        f32::from_bits(self.0[i].load(Relaxed))
    }
    #[inline(always)]
    fn set(&self, i: usize, v: f32) {
        self.0[i].store(v.to_bits(), Relaxed)
    }
}

struct Fit<'a> {
    g: &'a Game,
    f: Features,
    maps: Vec<Vec<usize>>,
    w: Shared,
    sq: Shared,
}

impl Fit<'_> {
    /// Carries on from `net`.
    fn new<'a>(g: &'a Game, net: &Net) -> Fit<'a> {
        let f = Features::learning(&g.rule, g.w, g.h);
        let n = f.weights();
        let fit = Fit { g, maps: symmetries(g.w, g.h), w: Shared::new(n, 0.0), sq: Shared::new(n, 1.0), f };
        // The tables that only exist for learning come last and start at zero.
        for (i, &w) in net.w.iter().enumerate() {
            let (stage, k) = (i / g.feats.len, i % g.feats.len);
            let at = if stage < STAGES { stage * fit.f.len + k } else { i - g.feats.len * STAGES + fit.f.len * STAGES };
            fit.w.set(at, w as f32 / SCALE);
        }
        fit
    }

    fn indices(&self, r: &Rec, map: &[usize], out: &mut Vec<usize>) {
        let turn = |b: BB| {
            let (mut b, mut m) = (b, BB::NONE);
            while b.any() {
                m |= bit(map[b.pop()]);
            }
            m
        };
        let mut p = Pos::new(self.g);
        p.bb = [turn(r.bb[0]), turn(r.bb[1])];
        p.dead = turn(r.dead);
        p.phase = r.phase;
        p.placed = r.placed;
        p.quiet = r.quiet as u16;
        let f = &self.f;
        let acc = Acc::new(f, &p);
        let base = f.stage(&p) * f.len;
        out.clear();
        for i in 0..f.active(r.phase) {
            out.push(base + f.offset[i] as usize + acc.idx[r.side as usize][i] as usize);
        }
        out.push(f.len * STAGES + material_index(self.g, &p, r.side as usize));
    }

    fn loss(&self, recs: &[Rec]) -> f32 {
        let mut idx = vec![];
        let mut sum = 0.0;
        for r in recs {
            self.indices(r, &self.maps[0], &mut idx);
            let p = sigmoid(idx.iter().map(|&i| self.w.get(i)).sum()).clamp(1e-5, 1.0 - 1e-5);
            sum -= r.target * p.ln() + (1.0 - r.target) * (1.0 - p).ln();
        }
        sum / recs.len().max(1) as f32
    }

    /// Learns from `steps` examples drawn from the pool at random.
    fn learn(&self, pool: &VecDeque<Vec<Rec>>, steps: usize, rate: f32, seed: u64) {
        // where each generation ends if all were laid in a row
        let ends: Vec<usize> = (1..=pool.len()).map(|k| pool.iter().take(k).map(|v| v.len()).sum()).collect();
        let total = *ends.last().unwrap();
        let next = AtomicUsize::new(0);
        std::thread::scope(|sc| {
            for t in 0..threads() {
                let (next, ends) = (&next, &ends);
                sc.spawn(move || {
                    let mut rng = Rng(seed * 77 + t as u64);
                    let mut idx = vec![];
                    while next.fetch_add(256, Relaxed) < steps {
                        for _ in 0..256 {
                            let k = rng.below(total);
                            let b = ends.partition_point(|&e| e <= k);
                            let r = &pool[b][ends[b] - 1 - k];
                            self.indices(r, &self.maps[rng.below(self.maps.len())], &mut idx);
                            let p = sigmoid(idx.iter().map(|&i| self.w.get(i)).sum());
                            let d = p - r.target;
                            let lr = rate * STEP[(r.phase != Phase::Place) as usize];
                            for &i in &idx {
                                let w = self.w.get(i);
                                let q = self.sq.get(i) + d * d;
                                self.sq.set(i, q);
                                self.w.set(i, w - lr * (d + 2e-4 * w) / q.sqrt());
                            }
                        }
                    }
                });
            }
        });
    }

    /// What has been learned so far, as a network to play with.
    fn net(&self) -> Net {
        let w: Vec<f32> = (0..self.w.0.len()).map(|i| self.w.get(i)).collect();
        Net { w: self.f.fold(&self.g.feats, &w).iter().map(|x| (x * SCALE).round().clamp(-16000.0, 16000.0) as i16).collect() }
    }
}

/// Score of `a` against `b` at a fixed number of nodes per move.
fn duel(g: &Game, a: &Net, b: &Net, games: usize, nodes: u64, seed: u64) -> f64 {
    let next = AtomicUsize::new(0);
    let sum = Mutex::new(0.0);
    std::thread::scope(|sc| {
        for _ in 0..threads() {
            sc.spawn(|| {
                let mut sa = Searcher::new(14, clock);
                let mut sb = Searcher::new(14, clock);
                loop {
                    let k = next.fetch_add(1, Relaxed);
                    if k >= games {
                        break;
                    }
                    let mut rng = Rng(seed * 7919 + (k / 2) as u64);
                    let mut p = Pos::new(g);
                    for _ in 0..4 {
                        if p.pending == 0 {
                            let x = random_action(&p, g, &mut rng);
                            p.apply(g, x);
                        }
                    }
                    sa.clear();
                    sb.clear();
                    let lim = || Limits { depth: 60, nodes, deadline: f64::MAX };
                    let first = k % 2 == 0;
                    let (end, _) = if first { play(g, p, [(a, &mut sa), (b, &mut sb)], lim) } else { play(g, p, [(b, &mut sb), (a, &mut sa)], lim) };
                    let w = end.winner;
                    *sum.lock().unwrap() += if w == DRAW { 0.5 } else { ((w == 0) == first) as u8 as f64 };
                }
            });
        }
    });
    let total = sum.into_inner().unwrap();
    total / games as f64
}

pub fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (id, minutes, out) = (args[1].as_str(), args[2].parse::<f64>().unwrap(), args[3].as_str());
    let nodes: u64 = env("NODES", 800);
    let g = game(id);
    let craft = Net::crafted(&g);
    let mut net = match args.get(4) {
        Some(p) => load_net(p, &g),
        None => Net::crafted(&g),
    };
    let fit = Fit::new(&g, &net);
    let mut champion = Net { w: net.w.clone() };
    let mut pool: VecDeque<Vec<Rec>> = VecDeque::new();
    let start = clock();
    let end = start + minutes * 60_000.0;
    let mut gen = 0;
    let mut played = 0;
    while clock() < end {
        gen += 1;
        let (recs, st) = self_play(&g, &net, end, nodes, gen);
        let games = st[0] + st[1] + st[2];
        played += games;
        let hold = recs.len() / 40;
        let held: Vec<Rec> = recs[..hold].to_vec();
        let made = recs.len();
        pool.push_back(recs[hold..].to_vec());
        // Early generations are poor teachers; let go of them quickly.
        while pool.len() > KEEP.min(1 + gen as usize * 2 / 3) {
            pool.pop_front();
        }
        let size: usize = pool.iter().map(|v| v.len()).sum();
        let before = fit.loss(&held);
        // Forget part of the step-size history so later generations can still move.
        for i in 0..fit.sq.0.len() {
            fit.sq.set(i, 1.0 + (fit.sq.get(i) - 1.0) * 0.6);
        }
        let left = ((end - clock()) / (end - start)).clamp(0.0, 1.0) as f32;
        // Every example moves all of its features, so the step shrinks with their number.
        let rate = (0.15 + 0.85 * left) / fit.f.n[0] as f32;
        fit.learn(&pool, size * 3 / 2, rate, gen * 10);
        fit.learn(&pool, size * 3 / 2, rate * 0.4, gen * 10 + 1);
        let after = fit.loss(&held);
        net = fit.net();
        print!(
            "gen {gen:3} {:5.1}m games {games} ({}/{}/{} len {}) pos {made} pool {size} loss {before:.4}->{after:.4}",
            (clock() - start) / 60_000.0, st[0], st[1], st[2], st[3] / games.max(1)
        );
        if gen % 3 == 0 || clock() >= end {
            let vs = duel(&g, &net, &champion, 400, 1200, gen);
            if vs >= 0.5 {
                champion = Net { w: net.w.clone() };
                save_net(out, &champion);
            }
            let c = duel(&g, &champion, &craft, 100, 1200, gen + 500);
            print!("  vs champion {vs:.3}  champion vs craft {c:.3} ({:+.0})", elo(c));
        }
        println!();
    }
    println!("done: {played} games");
}
