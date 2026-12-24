//! Command-line lab: speed tests, matches, the balance of a rule set, and puzzle making.
//!
//!   lab bench <rule> [net]
//!   lab match <rule> <netA> <netB> [games] [budget]
//!   lab balance <rule> <net> [games] [budget]
//!   lab puzzles <rule> <net> <count> [games] [file]
//!   lab pack <rule> <net>                                  writes the form the app loads
//!
//! A net is `material`, `craft` or a file. A budget is what each action may cost: `30` is
//! milliseconds of processor time, `n5000` is nodes. THREADS sets how many games run at once.

use diufang_engine::eval::Node;
use diufang_engine::native::*;
use diufang_engine::pos::*;
use diufang_engine::puzzle;
use diufang_engine::search::*;
use std::io::Write;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

fn arg<T: std::str::FromStr>(i: usize, default: T) -> T {
    std::env::args().nth(i).and_then(|s| s.parse().ok()).unwrap_or(default)
}

fn threads() -> usize {
    let cores = || std::thread::available_parallelism().map_or(4, |n| n.get());
    std::env::var("THREADS").ok().and_then(|s| s.parse().ok()).unwrap_or_else(cores)
}

fn bench() {
    let id: String = arg(2, "qifang".into());
    let g = game(&id);
    let net = open_net(&arg(3, "craft".to_string()), &g);
    println!("{id}: {} windows while placing, {} after, {} weights", g.feats.n[0], g.feats.n[1], g.feats.weights());
    let mut rng = Rng(7);
    let mut p = Pos::new(&g);
    let marks = [2, g.n / 3, g.n * 2 / 3, g.n + 6, g.n + 30];
    let mut s = Searcher::new(20, cpu_clock);
    for ply in 0..=g.n + 30 {
        if p.phase == Phase::Over {
            break;
        }
        if marks.contains(&ply) {
            s.clear();
            let t = cpu_clock();
            let mut reached = 0;
            let m = s.think(&g, &net, &Node::new(&g, p), &Limits { depth: 60, nodes: u64::MAX, deadline: t + 1000.0 }, |m, _| reached = m[0].depth);
            println!("  ply {ply:3} {:?} depth {:2} score {:6} nodes {:8} {:.2} Mnps", p.phase, reached.max(m[0].depth), m[0].score, s.nodes, s.nodes as f64 / (cpu_clock() - t) / 1000.0);
        }
        let mut s2 = Searcher::new(12, clock);
        let m = s2.think(&g, &net, &Node::new(&g, p), &Limits { depth: 2, nodes: u64::MAX, deadline: f64::MAX }, |_, _| {});
        let a = if rng.below(5) == 0 { random_action(&p, &g, &mut rng) } else { m[0].action };
        p.apply(&g, a);
    }
}

/// Mean score and its 95 % margin. Both games of a pair start alike, so pairs are the sample.
fn score(pairs: &[usize; 5]) -> (f64, f64) {
    let n: usize = pairs.iter().sum();
    let mean = |f: &dyn Fn(f64) -> f64| pairs.iter().enumerate().map(|(i, &c)| f(i as f64 / 4.0) * c as f64).sum::<f64>();
    let m = mean(&|x| x) / n as f64;
    let var = mean(&|x| (x - m).powi(2)) / (n.max(2) - 1) as f64;
    (m, 1.96 * (var / n as f64).sqrt())
}

fn run_match(balance: bool) {
    let id: String = arg(2, "qifang".into());
    let g = game(&id);
    let name: String = arg(3, "craft".into());
    let a = open_net(&name, &g);
    let shift = if balance { 0 } else { 1 };
    let b = open_net(&if balance { name } else { arg(4, "material".to_string()) }, &g);
    let pairs = arg(4 + shift, 200usize).div_ceil(2);
    let budget: String = arg(5 + shift, "30".into());
    let lim = || match budget.strip_prefix('n') {
        Some(n) => Limits { depth: 60, nodes: n.parse().expect("nodes"), deadline: f64::MAX },
        None => Limits { depth: 60, nodes: u64::MAX, deadline: cpu_clock() + budget.parse::<f64>().expect("milliseconds") },
    };
    let next = AtomicUsize::new(0);
    // pairs by half points of A, then games won by the first player, by the second, drawn,
    // then actions, and games that ran out of quiet moves
    let tally = Mutex::new(([0usize; 5], [0usize; 3], 0, 0));
    std::thread::scope(|sc| {
        for _ in 0..threads() {
            sc.spawn(|| {
                let mut sa = Searcher::new(18, cpu_clock);
                let mut sb = Searcher::new(18, cpu_clock);
                loop {
                    let k = next.fetch_add(1, Relaxed);
                    if k >= pairs {
                        break;
                    }
                    let mut rng = Rng(k as u64 * 977 + 13);
                    let mut start = Pos::new(&g);
                    for _ in 0..4 {
                        if start.pending == 0 {
                            start.apply(&g, random_action(&start, &g, &mut rng));
                        }
                    }
                    let mut half = 0;
                    for seat in 0..2 {
                        sa.clear();
                        sb.clear();
                        let (end, len) = if seat == 0 { play(&g, start, [(&a, &mut sa), (&b, &mut sb)], lim) } else { play(&g, start, [(&b, &mut sb), (&a, &mut sa)], lim) };
                        let w = end.winner;
                        half += if w == DRAW { 1 } else { 2 * (w == seat) as usize };
                        let mut t = tally.lock().unwrap();
                        t.1[w as usize] += 1;
                        t.2 += len;
                        t.3 += (end.end == END_QUIET) as usize;
                    }
                    tally.lock().unwrap().0[half] += 1;
                }
            });
        }
    });
    let (halves, [first, second, drawn], actions, quiet) = tally.into_inner().unwrap();
    let games = pairs * 2;
    if balance {
        let share = |n: usize| n as f64 / games as f64;
        let m = share(first) + share(drawn) / 2.0;
        let spread = share(first) * (1.0 - m).powi(2) + share(second) * m * m + share(drawn) * (0.5 - m).powi(2);
        let margin = 1.96 * (spread / games as f64).sqrt();
        println!(
            "{id:10} first {:4.1}%  second {:4.1}%  draws {:4.1}%  first player scores {:.3} ± {margin:.3}  ({games} games, {} actions on average, {:4.1}% ended by the limit on quiet moves)",
            share(first) * 100.0, share(second) * 100.0, share(drawn) * 100.0, m, actions / games, share(quiet) * 100.0
        );
    } else {
        let (s, e) = score(&halves);
        println!(
            "{id}: score {s:.3} ± {e:.3}  elo {:+.0} [{:+.0}, {:+.0}]  | {games} games, first player won {first}, second {second}, drawn {drawn}, {} actions on average",
            elo(s), elo(s - e), elo(s + e), actions / games
        );
    }
}

fn puzzles() {
    let id: String = arg(2, "qifang".into());
    let g = game(&id);
    let net = open_net(&arg(3, "craft".to_string()), &g);
    let count: usize = arg(4, 10);
    let path: String = arg(6, concat!(env!("CARGO_MANIFEST_DIR"), "/../src/content/puzzles.json").into());
    let there = || puzzle::there(&path, &g, &id);
    println!("{id}: there are {}", puzzle::describe(&there()));
    let found = puzzle::mine(&g, &net, arg(5, 200), threads());
    println!("{id}: found {}", puzzle::describe(&found));
    let firm = puzzle::confirm(&g, &net, puzzle::pick(&g, found, there(), count * 2), threads());
    println!("{id}: confirmed {}", puzzle::describe(&firm));
    let new = puzzle::pick(&g, firm, there(), count);
    println!("{id}: added {}", puzzle::describe(&new));
    puzzle::write(&path, &g, &id, &new);
}

fn pack() {
    let g = game(&arg::<String>(2, "qifang".into()));
    let bytes = open_net(&arg(3, "craft".to_string()), &g).pack(&g);
    std::io::stdout().write_all(&bytes).unwrap();
}

fn main() {
    match std::env::args().nth(1).as_deref() {
        Some("bench") => bench(),
        Some("match") => run_match(false),
        Some("balance") => run_match(true),
        Some("puzzles") => puzzles(),
        Some("pack") => pack(),
        _ => eprintln!("usage: lab bench|match|balance|puzzles|pack <rule> ..."),
    }
}
