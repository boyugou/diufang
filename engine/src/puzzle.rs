//! Puzzles from self-play: positions where exactly one action is any good, followed
//! through the enemy's best defence for as long as that stays true.

use super::eval::{symmetries, Net, Node, SCALE};
use super::native::*;
use super::pos::*;
use super::rules::*;
use super::search::*;
use super::{from_of, to_of, Act, BB, LARGE};
use crate::set::Set;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

pub struct Puzzle {
    start: Pos,
    line: Vec<Act>,
    /// how many actions of `line` belong to the puzzle; the rest shows what it was for
    ask: usize,
    theme: &'static str,
    wins: bool,
    /// stones taken minus stones lost over the whole line
    net: i32,
    /// the score the solver must have reached by its end
    least: i32,
    level: usize,
    worth: f32,
}

/// Nodes for a first look, for a real one, for the enemy's replies, for the last check, and
/// there for each of the other actions by itself.
const SCREEN: u64 = 12_000;
const DEEP: u64 = 600_000;
const REPLY: u64 = 300_000;
const CONFIRM: u64 = 4_000_000;
const EACH: u64 = 300_000;
/// How long the naive player keeps looking.
const PATIENCE: u64 = 1_000_000;

/// The longest line, and how much of it may come after the last question: nobody sees the
/// point of a move that pays off ten actions later. A win may take until the end.
const LINE: usize = 18;
const AFTER: usize = 6;

/// How the puzzles of a rule set spread over the levels, in per cent. Most players are beginners.
const SPREAD: [usize; 5] = [30, 27, 20, 13, 10];

/// Scores from which a position counts as good, about 73 % and 40 %.
const GOOD: i32 = 250;
const HELD: i32 = -100;

/// By how much the solver must stand better after the line than the board looked before it.
const CLEAR: i32 = 200;

fn chance(score: i32) -> f32 {
    1.0 / (1.0 + (-score as f32 / SCALE).exp())
}

/// How much worse every other action must be if the best one is good, and if it only holds. On a
/// large board a stone counts for less.
const WORSE: [i32; 2] = if LARGE { [250, 350] } else { [450, 600] };

/// The score every other action must stay under for `score` to stand alone. A good position
/// has to become an open one at best, and one that can just be held has to be lost.
fn bar(score: i32) -> Option<i32> {
    match score {
        GOOD.. => Some((score - WORSE[0]).min(200)),
        HELD.. => Some(score - WORSE[1]),
        _ => None,
    }
}

struct Answer {
    action: Act,
    score: i32,
    bar: i32,
}

/// Do all actions but the first of `m` stay under `bar`?
fn alone(s: &mut Searcher, g: &Game, net: &Net, n: &Node, m: &[RootMove], depth: i32, nodes: u64, bar: i32) -> bool {
    s.begin(&Limits { depth: 0, nodes, deadline: f64::MAX });
    // A win ends the search early. Others may win too, only later, so they get all the nodes.
    let deepest = if m[0].score > WON { 40 } else { depth };
    for d in depth..=deepest {
        for x in &m[1..] {
            let v = s.value(g, net, n, x.action, d - 1, bar - 1, bar, 0);
            if s.stopped {
                return d > depth;
            }
            if v >= bar {
                return false;
            }
        }
    }
    true
}

/// The only good action, if there is one.
fn only(s: &mut Searcher, g: &Game, net: &Net, p: Pos, nodes: u64) -> Option<Answer> {
    let n = Node::new(g, p);
    s.clear();
    s.path.clear();
    let mut depth = 1;
    let m = s.think(g, net, &n, &Limits { depth: 40, nodes, deadline: f64::MAX }, |m, _| depth = depth.max(m[0].depth));
    let bar = bar(m[0].score)?;
    alone(s, g, net, &n, &m, depth, nodes * 2, bar).then_some(Answer { action: m[0].action, score: m[0].score, bar })
}

/// Nodes after which a player with these weights settles on `a`.
fn effort(s: &mut Searcher, g: &Game, naive: &Net, p: Pos, a: Act) -> u64 {
    s.clear();
    s.path.clear();
    let mut since = None;
    let m = s.think(g, naive, &Node::new(g, p), &Limits { depth: 40, nodes: PATIENCE, deadline: f64::MAX }, |m, k| {
        since = if m[0].action == a { since.or(Some(k)) } else { None };
    });
    since.filter(|_| m[0].action == a).unwrap_or(PATIENCE)
}

fn count(g: &Game, p: &Pos) -> usize {
    let mut acts = Actions::new();
    p.actions(g, &mut acts);
    acts.n
}

/// Points where `who` could complete a shape if it were to act now.
fn doors(g: &Game, p: &Pos, who: u8) -> BB {
    if p.phase == Phase::Over || p.phase == Phase::Press {
        return BB::NONE;
    }
    let mut q = *p;
    q.side = who;
    q.pending = 0;
    q.yielding = false;
    let mut acts = Actions::new();
    q.actions(g, &mut acts);
    acts.as_slice().iter().filter(|&&a| q.gain_of(g, a) > 0).fold(BB::NONE, |m, &a| m | bit(to_of(a)))
}

/// Would a beginner play this without thinking: the one shape there is to complete, or
/// one of the last two stones that can be taken?
fn plain(g: &Game, p: &Pos, a: Act) -> bool {
    if a & KIND == TAKE {
        return count(g, p) <= 2;
    }
    p.gain_of(g, a) > 0 && doors(g, p, p.side).len() == 1
}

fn theme(g: &Game, start: &Pos, line: &[Act], ask: usize) -> &'static str {
    let me = start.side;
    let mut p = *start;
    // points left open by breaking up a shape of one's own
    let mut holes = BB::NONE;
    let (mut double, mut long, mut mill, mut fork, mut block, mut siege) = (false, false, false, false, false, false);
    for (i, &a) in line.iter().enumerate() {
        let mine = p.side == me;
        let asked = i < ask;
        let made = p.completes(g, a);
        // A shape that the rules deny as a repeat is nothing to build on.
        let good = made.iter().filter(|x| !x.2).count();
        let square = |i: u8| g.patterns[i as usize].shape == Shape::Square;
        let own = p.bb[me as usize];
        if mine && a & KIND != TAKE {
            long |= asked && made.iter().any(|x| !square(x.0));
            double |= good >= 2;
            if a & KIND == MOVE {
                let f = from_of(a);
                let opens = g.patterns_at(f).iter().any(|&i| square(i) && own & g.patterns[i as usize].mask == g.patterns[i as usize].mask);
                mill |= good > 0 && good == made.len() && (opens || (holes & bit(to_of(a))).any());
                if opens && asked {
                    holes |= bit(f);
                }
            }
            block |= asked && made.is_empty() && (doors(g, &p, 1 - me) & bit(to_of(a))).any();
        }
        let before = p.stones()[1 - me as usize];
        p.apply(g, a);
        fork |= mine && asked && a & KIND != TAKE && made.is_empty() && doors(g, &p, me).len() >= 2;
        siege |= mine && asked && a & KIND != TAKE && before >= p.stones()[1 - me as usize] + 2;
    }
    match () {
        _ if p.end == END_STUCK && p.winner == me => "starve",
        _ if line[0] & KIND == TAKE => "take",
        _ if siege => "siege",
        _ if long => "line",
        _ if double => "double",
        _ if mill => "mill",
        _ if fork => "fork",
        _ if block => "block",
        // The shape is there for all to see, but not what to take for it.
        _ if !start.completes(g, line[0]).is_empty() => "take",
        _ => "quiet",
    }
}

/// The score of `p` for `me`, once somebody has a choice again.
fn stand(s: &mut Searcher, g: &Game, net: &Net, mut p: Pos, me: u8, nodes: u64) -> i32 {
    while p.phase != Phase::Over {
        let mut acts = Actions::new();
        p.actions(g, &mut acts);
        if acts.n > 1 {
            s.clear();
            s.path.clear();
            let v = s.think(g, net, &Node::new(g, p), &Limits { depth: 40, nodes, deadline: f64::MAX }, |_, _| {})[0].score;
            return if p.side == me { v } else { -v };
        }
        p.apply(g, acts.a[0]);
    }
    match p.winner {
        DRAW => 0,
        w if w == me => MATE,
        _ => -MATE,
    }
}

/// Plays `a`. Returns the stones the enemy of `me` loses by it, less those `me` loses.
fn step(g: &Game, p: &mut Pos, a: Act, me: u8) -> i32 {
    let (side, before) = (p.side, p.stones());
    p.apply(g, a);
    let after = p.stones();
    let lost = |s: u8| before[s as usize] as i32 - after[s as usize] as i32 + (a & KIND == PLACE && side == s) as i32;
    lost(1 - me) - lost(me)
}

/// Follows the line from a promising position. `None` if it does not make a puzzle.
fn follow(s: &mut Searcher, g: &Game, net: &Net, mut start: Pos) -> Option<Puzzle> {
    start.quiet = 0;
    let me = start.side;
    let (mut p, mut line, mut ask, mut won) = (start, vec![], 0, 0);
    let mut answers: Vec<Answer> = vec![];
    let mut trivial = true;
    // The puzzle lasts for as long as there is a single good answer.
    while p.phase != Phase::Over && line.len() < LINE {
        let a = if p.side != me || count(g, &p) == 1 {
            best(s, g, net, p, REPLY)
        } else {
            let Some(x) = (answers.len() < 4).then(|| only(s, g, net, p, DEEP)).flatten() else { break };
            trivial &= plain(g, &p, x.action);
            let a = x.action;
            answers.push(x);
            a
        };
        line.push(a);
        if p.side == me {
            ask = line.len();
        }
        won += step(g, &mut p, a, me);
    }
    let defends = answers.first()?.score < GOOD;
    // Then it shows what it was for, up to a point where the enemy cannot hit back.
    let mut shown = false;
    while p.phase != Phase::Over && line.len() < LINE {
        let a = best(s, g, net, p, REPLY);
        shown = p.side != me && (won > 0 || defends) && a & KIND != TAKE && p.gain_of(g, a) == 0;
        if shown {
            break;
        }
        line.push(a);
        won += step(g, &mut p, a, me);
    }
    let wins = p.phase == Phase::Over && p.winner == me;
    let theme = theme(g, &start, &line, ask);
    // An answer has to pay. Only closing a door may merely keep what one has.
    let pays = wins || won > 0 || won == 0 && theme == "block";
    if trivial || !pays || !(wins || shown && line.len() <= ask + AFTER) {
        return None;
    }
    // A stone gained is no answer if the game goes the wrong way for it.
    let look = net.eval(g, &Node::new(g, start), me as usize);
    let least = (look + CLEAR).max(if defends { 0 } else { GOOD });
    if !wins && stand(s, g, net, p, me, DEEP) < least {
        return None;
    }
    let gap = answers.iter().map(|x| x.score - x.bar).min()?;
    let worth = answers.len().min(3) as f32
        + if start.gain_of(g, line[0]) == 0 { 2.0 } else { 0.0 }
        + if wins { 1.5 } else { won.min(4) as f32 * 0.4 }
        + (gap as f32 / 450.0).min(3.0) * 0.4
        - if defends { 1.0 } else { 0.0 }
        - (line.len() - ask) as f32 * 0.2;
    let level = level(s, g, &start, &line[..ask], answers.len());
    Some(Puzzle { start, theme, line, ask, wins, net: won, least, level, worth })
}

/// 1 to 5, by how far one has to look for the hardest answer. The trained network sees most
/// answers at a glance, which says little about how hard they are for a person, so this asks
/// a player with the hand-written weights. A long string of answers is a level harder, and
/// another one if it is very long, or if turn after turn there is nothing to be had.
fn level(s: &mut Searcher, g: &Game, start: &Pos, asked: &[Act], answers: usize) -> usize {
    let naive = Net::crafted(g);
    let (mut p, mut hardest, mut calm) = (*start, 0, 0);
    for &a in asked {
        let mine = p.side == start.side;
        if mine && count(g, &p) > 1 {
            hardest = hardest.max(effort(s, g, &naive, p, a));
        }
        let made = a & KIND == TAKE || p.gain_of(g, a) > 0;
        calm += (step(g, &mut p, a, start.side) <= 0 && mine && !made) as usize;
    }
    let far = [300, 3_000, 30_000, 300_000].iter().filter(|&&n| hardest > n).count();
    (1 + far + (answers > 2) as usize + (answers > 3 || calm > 2) as usize).min(5)
}

fn best(s: &mut Searcher, g: &Game, net: &Net, p: Pos, nodes: u64) -> Act {
    s.path.clear();
    s.think(g, net, &Node::new(g, p), &Limits { depth: 40, nodes, deadline: f64::MAX }, |_, _| {})[0].action
}

/// Does a search that looks much further agree that every answer is the only good one, and
/// that the line brings the solver what the first answer promises, neither less nor, by a
/// mistake of the enemy, much more?
fn holds(s: &mut Searcher, g: &Game, net: &Net, z: &Puzzle) -> bool {
    let (mut p, me) = (z.start, z.start.side);
    let mut promised = None;
    for (i, &a) in z.line.iter().enumerate() {
        let mut acts = Actions::new();
        p.actions(g, &mut acts);
        if i < z.ask && p.side == me && acts.n > 1 {
            let Some(x) = only(s, g, net, p, CONFIRM).filter(|x| x.action == a) else { return false };
            promised = promised.or(Some(x.score));
            // A narrow line can lead to a win far beyond the depth that all actions reach together.
            let mut others = acts.as_slice().iter().filter(|&&b| b != a);
            if others.any(|&b| {
                let mut q = p;
                q.apply(g, b);
                stand(s, g, net, q, me, EACH) >= x.bar
            }) {
                return false;
            }
        }
        p.apply(g, a);
    }
    let promised = promised.unwrap_or(0);
    if z.wins {
        return promised > WON;
    }
    let end = stand(s, g, net, p, me, CONFIRM);
    end >= z.least && (chance(end) - chance(promised)).abs() < 0.15
}

/// Runs `job` with a searcher of its own on each thread and gathers what they return.
fn gather(threads: usize, job: impl Fn(&mut Searcher) -> Vec<Puzzle> + Sync) -> Vec<Puzzle> {
    std::thread::scope(|sc| {
        let all: Vec<_> = (0..threads).map(|_| sc.spawn(|| job(&mut Searcher::new(20, clock)))).collect();
        all.into_iter().flat_map(|h| h.join().unwrap()).collect()
    })
}

/// Where a game begins that is searched. As long as there are two hundred stones on a large board, one of them
/// decides nothing. So there it begins near its end, with a crowd of stones in one part of the board.
fn beginning(g: &Game, rng: &mut Rng) -> Pos {
    if !LARGE {
        return Pos::new(g);
    }
    let [w, h] = [g.w, g.h].map(|n| (7 + rng.below(5)).min(n));
    let (left, top) = (rng.below(g.w - w + 1), rng.below(g.h - h + 1));
    let each = (w * h * (50 + rng.below(36)) / 200) as u32;
    let placed = g.rule.hand[0].saturating_add(g.rule.hand[1]);
    let mut p = Pos { phase: Phase::Move, side: rng.below(2) as u8, hand: [0, 0], placed, ..Pos::new(g) };
    for who in 0..2 {
        while p.bb[who].len() < each {
            let q = (top + rng.below(h)) * g.w + left + rng.below(w);
            if p.cell(q) == 0 {
                p.bb[who] |= bit(q);
            }
        }
    }
    // Which works out its key as well.
    Pos::load(g, &p.save(g)).expect("a position")
}

/// Self-play with the odd mistake, looking for positions worth asking about.
pub fn mine(g: &Game, net: &Net, games: usize, threads: usize) -> Vec<Puzzle> {
    let next = AtomicUsize::new(0);
    gather(threads, |deep| {
        let mut s = Searcher::new(16, clock);
        let mut found = vec![];
        loop {
            let game = next.fetch_add(1, Relaxed);
            if game >= games {
                return found;
            }
            play_out(g, net, &mut Rng(game as u64 * 7_001 + 1), &mut s, deep, &mut found);
        }
    })
}

fn play_out(g: &Game, net: &Net, rng: &mut Rng, s: &mut Searcher, deep: &mut Searcher, found: &mut Vec<Puzzle>) {
    let mut p = beginning(g, rng);
    let opening = rng.below(12);
    let (mut plies, mut rest) = (0, 0);
    s.clear();
    while p.phase != Phase::Over {
        plies += 1;
        if plies <= opening || count(g, &p) == 1 {
            p.apply(g, random_action(&p, g, rng));
            continue;
        }
        s.path.clear();
        let n = Node::new(g, p);
        let m = s.think(g, net, &n, &Limits { depth: 30, nodes: SCREEN, deadline: f64::MAX }, |_, _| {});
        if m[0].score < -WON {
            return;
        }
        // One fight is worth one question, not one at every step.
        if rest > 0 {
            rest -= 1;
        } else if bar(m[0].score).is_some_and(|bar| alone(s, g, net, &n, &m, m[0].depth.max(2), SCREEN * 3, bar)) {
            if let Some(z) = follow(deep, g, net, p) {
                rest = 6;
                found.push(z);
            }
        }
        let a = if rng.below(100) < 20 { m[rng.below(m.len().min(8))].action } else { m[0].action };
        p.apply(g, a);
    }
}

/// Drops the puzzles that a much longer search does not agree with.
pub fn confirm(g: &Game, net: &Net, all: Vec<Puzzle>, threads: usize) -> Vec<Puzzle> {
    let queue = Mutex::new(all);
    gather(threads, |s| {
        let mut good = vec![];
        loop {
            let Some(z) = queue.lock().unwrap().pop() else { return good };
            if holds(s, g, net, &z) {
                good.push(z);
            }
        }
    })
}

fn turn(g: &Game, b: BB, m: &[usize]) -> BB {
    (0..g.n).filter(|&q| (b & bit(q)).any()).fold(BB::NONE, |x, q| x | bit(m[q]))
}

/// Stones that differ between two boards seen by their solvers, over all mirror images.
fn apart(g: &Game, a: &Pos, b: &Pos) -> u32 {
    let (x, y) = (a.side as usize, b.side as usize);
    let differ = |m: &Vec<usize>| (turn(g, a.bb[x], m) ^ b.bb[y]).len() + (turn(g, a.bb[1 - x], m) ^ b.bb[1 - y]).len();
    symmetries(g.w, g.h).iter().map(differ).min().unwrap()
}

/// The best that make `count` together with those that are there, spread over levels and themes, without near copies.
pub fn pick(g: &Game, mut all: Vec<Puzzle>, there: Vec<Puzzle>, count: usize) -> Vec<Puzzle> {
    all.sort_by(|a, b| b.worth.total_cmp(&a.worth));
    let old = there.len();
    let mut out = there;
    let mut take = |level: usize, most: usize| {
        // Every round lets each theme take one more, so none can crowd out the rest.
        for round in 1..=count {
            let mut i = 0;
            while i < all.len() && out.len() < count && out.iter().filter(|o| o.level == level).count() < most {
                let z = &all[i];
                if z.level != level || out.iter().filter(|o| o.level == level && o.theme == z.theme).count() >= round {
                    i += 1;
                } else if out.iter().any(|o| apart(g, &o.start, &z.start) < 10) {
                    all.remove(i);
                } else {
                    out.push(all.remove(i));
                }
            }
        }
    };
    // Every level gets its share; what one cannot fill goes to the others, easy ones first.
    for (level, share) in (1..).zip(SPREAD) {
        take(level, (count * share).div_ceil(100));
    }
    for level in 1..=5 {
        take(level, count);
    }
    let mut new = out.split_off(old);
    new.sort_by(|a, b| a.level.cmp(&b.level).then(b.worth.total_cmp(&a.worth)));
    new
}

/// How many there are of each level and theme, for a look at a batch.
pub fn describe(all: &[Puzzle]) -> String {
    let levels: Vec<String> = (1..=5).map(|l| all.iter().filter(|z| z.level == l).count().to_string()).collect();
    let mut themes: Vec<&str> = all.iter().map(|z| z.theme).collect();
    themes.sort();
    themes.dedup();
    let themes: Vec<String> = themes.iter().map(|t| format!("{t} {}", all.iter().filter(|z| z.theme == *t).count())).collect();
    format!("{} (levels {}; {})", all.len(), levels.join("/"), themes.join(", "))
}

fn base64(b: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    b.chunks(3)
        .flat_map(|c| {
            let v = c.iter().chain(&[0, 0]).take(3).fold(0, |v, &x| v << 8 | x as usize);
            (0..4).map(move |i| if i <= c.len() { T[v >> (18 - 6 * i) & 63] as char } else { '=' })
        })
        .collect()
}

fn unbase64(s: &str) -> Vec<u8> {
    let digit = |c: u8| match c {
        b'A'..=b'Z' => c - b'A',
        b'a'..=b'z' => c - b'a' + 26,
        b'0'..=b'9' => c - b'0' + 52,
        b'+' => 62,
        _ => 63,
    };
    let digits: Vec<u8> = s.bytes().filter(|&c| c != b'=').map(digit).collect();
    digits.chunks(4).flat_map(|c| (1..c.len()).map(move |i| c[i - 1] << (2 * i) | c[i] >> (6 - 2 * i))).collect()
}

fn json(g: &Game, rule: &str, z: &Puzzle) -> serde_json::Value {
    // Named after the position, whichever way round it lies.
    let me = z.start.side as usize;
    let looks = |m: &Vec<usize>| (turn(g, z.start.bb[me], m), turn(g, z.start.bb[1 - me], m), turn(g, z.start.dead, m));
    let (own, foe, dead) = symmetries(g.w, g.h).iter().map(looks).min().unwrap();
    let [own, foe, dead] = [own, foe, dead].map(|x| x.word());
    let name = Rng(own ^ foe.rotate_left(21) ^ dead.rotate_left(42) ^ (z.start.pending as u64) << 60).next() & 0xff_ffff;
    serde_json::json!({
        "id": format!("{rule}-{name:06x}"),
        "rule": rule,
        "start": base64(&z.start.save(g)),
        "side": z.start.side,
        "line": z.line,
        "ask": z.ask,
        "wins": z.wins,
        "net": z.net,
        "level": z.level,
        "theme": z.theme,
    })
}

fn stored(path: &str) -> Vec<serde_json::Value> {
    std::fs::read_to_string(path).map_or(vec![], |s| serde_json::from_str(&s).expect("a list of puzzles"))
}

/// The puzzles that the file has for this rule set, as far as `pick` has to know them.
pub fn there(path: &str, g: &Game, rule: &str) -> Vec<Puzzle> {
    const THEMES: [&str; 9] = ["take", "line", "double", "mill", "fork", "block", "siege", "starve", "quiet"];
    let puzzle = |x: &serde_json::Value| Puzzle {
        start: Pos::load(g, &unbase64(x["start"].as_str().unwrap())).expect("a position of this rule set"),
        line: vec![],
        ask: 0,
        theme: THEMES.into_iter().find(|t| x["theme"] == *t).expect("a theme"),
        wins: false,
        net: 0,
        least: 0,
        level: x["level"].as_u64().unwrap() as usize,
        worth: 0.0,
    };
    stored(path).iter().filter(|x| x["rule"] == rule).map(puzzle).collect()
}

/// Puts the puzzles into the file, behind those it has for this rule set. Those stay: somebody may have solved them.
pub fn write(path: &str, g: &Game, rule: &str, puzzles: &[Puzzle]) {
    let mut all = stored(path);
    let end = all.iter().rposition(|x| x["rule"] == rule).map_or(all.len(), |i| i + 1);
    all.splice(end..end, puzzles.iter().map(|z| json(g, rule, z)));
    let lines: Vec<String> = all.iter().map(|x| format!("  {x}")).collect();
    std::fs::write(path, format!("[\n{}\n]\n", lines.join(",\n"))).unwrap();
}
