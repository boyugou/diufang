// Included by `reference.rs` twice, with `engine` for either size of board.

use diufang_engine::set::Set;
use engine::eval::{symmetries, Acc, Net, Node};
use engine::native::*;
use engine::pos::*;
use engine::rules::*;
use engine::search::*;
use engine::{at, from_of, mk_move, to_of, Act, BB, MAX_POINTS};
use std::collections::BTreeSet;

type P = (i32, i32);

struct Naive {
    r: Rule,
    cell: Vec<Vec<char>>, // '.', 'a', 'b', 'x' dead
    side: usize,
    phase: &'static str,
    pending: u32,
    yielding: bool,
    /// who cannot move, while both sides take another stone to change that
    shut_in: Option<usize>,
    hand: [u8; 2],
    owed: [u32; 2],
    first_form: Option<usize>,
    first_press: usize,
    captured: bool,
    placed: u32,
    quiet: u32,
    last_shapes: [BTreeSet<Vec<P>>; 2],
    last_stone: [Option<P>; 2],
    /// shapes completed by the last action, what each earns, and whether it was denied
    made: Vec<(Vec<P>, u32, bool)>,
    winner: Option<Option<usize>>,
}

const NAME: [char; 2] = ['a', 'b'];

impl Naive {
    fn new(r: Rule) -> Naive {
        Naive {
            r,
            cell: vec![vec!['.'; r.cols as usize]; r.rows as usize],
            side: 0,
            phase: "place",
            pending: 0,
            yielding: false,
            shut_in: None,
            hand: r.hand,
            owed: [0, 0],
            first_form: None,
            first_press: 0,
            captured: false,
            placed: 0,
            quiet: 0,
            last_shapes: Default::default(),
            last_stone: [None, None],
            made: vec![],
            winner: None,
        }
    }
    fn w(&self) -> i32 {
        self.r.cols as i32
    }
    fn h(&self) -> i32 {
        self.r.rows as i32
    }
    fn get(&self, p: P) -> Option<char> {
        (p.0 >= 0 && p.1 >= 0 && p.0 < self.h() && p.1 < self.w()).then(|| self.cell[p.0 as usize][p.1 as usize])
    }
    fn put(&mut self, p: P, c: char) {
        self.cell[p.0 as usize][p.1 as usize] = c;
    }
    fn points(&self) -> Vec<P> {
        (0..self.h()).flat_map(|r| (0..self.w()).map(move |c| (r, c))).collect()
    }
    fn count(&self, s: usize) -> usize {
        self.points().iter().filter(|&&p| self.get(p) == Some(NAME[s])).count()
    }
    fn centre(&self) -> Option<P> {
        (self.w() % 2 == 1 && self.h() % 2 == 1).then(|| (self.h() / 2, self.w() / 2))
    }

    /// Every completed shape belonging to `s`, with what it earns.
    fn shapes(&self, s: usize) -> Vec<(Vec<P>, u32)> {
        let own = |ps: &[P]| ps.iter().all(|&p| self.get(p) == Some(NAME[s]));
        let mut out = vec![];
        let mut add = |ps: Vec<P>, gain: u8| {
            if gain > 0 && own(&ps) {
                out.push((ps, gain as u32));
            }
        };
        for (r, c) in self.points() {
            add(vec![(r, c), (r, c + 1), (r + 1, c), (r + 1, c + 1)], self.r.square);
        }
        for r in 0..self.h() {
            let edge = r == 0 || r == self.h() - 1;
            add((0..self.w()).map(|c| (r, c)).collect(), if edge { self.r.line_edge } else { self.r.line_inner });
        }
        for c in 0..self.w() {
            let edge = c == 0 || c == self.w() - 1;
            add((0..self.h()).map(|r| (r, c)).collect(), if edge { self.r.line_edge } else { self.r.line_inner });
        }
        for k in -30..30 {
            let down: Vec<P> = self.points().into_iter().filter(|p| p.1 - p.0 == k).collect();
            let up: Vec<P> = self.points().into_iter().filter(|p| p.1 + p.0 == k).collect();
            for d in [down, up] {
                if (3..=8).contains(&d.len()) {
                    let g = self.r.diag[d.len() - 3];
                    add(d, g);
                }
            }
        }
        if let Some((r, c)) = self.centre() {
            let (h, w) = (self.h() - 1, self.w() - 1);
            add(vec![(r, c), (0, 0), (0, w), (h, 0), (h, w)], self.r.tiger_big);
            add(vec![(r, c), (r - 1, c - 1), (r - 1, c + 1), (r + 1, c - 1), (r + 1, c + 1)], self.r.tiger_small);
        }
        out
    }

    fn targets(&self) -> Vec<P> {
        if self.yielding {
            return self.points().into_iter().filter(|&p| self.get(p) == Some(NAME[self.side])).collect();
        }
        self.targets_of(self.side)
    }

    /// What side `s` may take from the other.
    fn targets_of(&self, s: usize) -> Vec<P> {
        let foe = 1 - s;
        let all: Vec<P> = self.points().into_iter().filter(|&p| self.get(p) == Some(NAME[foe])).collect();
        let safe: BTreeSet<P> = self.shapes(foe).into_iter().flat_map(|s| s.0).collect();
        let loose: Vec<P> = all.iter().copied().filter(|p| !safe.contains(p)).collect();
        match self.r.protect {
            PROTECT_NONE => all,
            PROTECT_HARD => loose,
            _ if loose.is_empty() => all,
            _ => loose,
        }
    }

    fn steps(&self, s: usize) -> Vec<(P, P)> {
        let mut out = vec![];
        for p in self.points() {
            if self.get(p) != Some(NAME[s]) {
                continue;
            }
            for d in [(0, 1), (0, -1), (1, 0), (-1, 0)] {
                let mut q = (p.0 + d.0, p.1 + d.1);
                while self.get(q) == Some('.') {
                    out.push((p, q));
                    if self.r.slide == 0 {
                        break;
                    }
                    q = (q.0 + d.0, q.1 + d.1);
                }
            }
            if let (1.., Some(m)) = (self.r.palace, self.centre()) {
                for d in [(1, 1), (1, -1), (-1, 1), (-1, -1)] {
                    let q = (p.0 + d.0, p.1 + d.1);
                    if (p == m || q == m) && self.get(q) == Some('.') {
                        out.push((p, q));
                    }
                }
            }
        }
        out
    }

    fn id(&self, p: P) -> usize {
        (p.0 * self.w() + p.1) as usize
    }

    fn legal(&self) -> BTreeSet<Act> {
        if self.phase == "over" {
            return BTreeSet::new();
        }
        if self.pending > 0 {
            return self.targets().into_iter().map(|p| TAKE | at(self.id(p))).collect();
        }
        if self.phase == "place" {
            return self.open().into_iter().map(|p| at(self.id(p))).collect();
        }
        self.steps(self.side).into_iter().map(|(a, b)| mk_move(self.id(a), self.id(b))).collect()
    }

    /// Points where a stone may be placed.
    fn open(&self) -> Vec<P> {
        let c = self.centre();
        let corner = |p: P| (p.0 == 0 || p.0 == self.h() - 1) && (p.1 == 0 || p.1 == self.w() - 1);
        self.points()
            .into_iter()
            .filter(|&p| self.get(p) == Some('.'))
            .filter(|&p| self.placed > 0 || self.r.center_first == 0 || c.is_none() || Some(p) == c)
            .filter(|&p| self.r.no_corners == 0 || !corner(p))
            .collect()
    }

    fn surround(&mut self, p: P) -> bool {
        let foe = NAME[1 - self.side];
        let mut gone: BTreeSet<P> = BTreeSet::new();
        for d in [(0, 1), (0, -1), (1, 0), (-1, 0)] {
            let q = (p.0 + d.0, p.1 + d.1);
            if self.get(q) != Some(foe) {
                continue;
            }
            let mut group = BTreeSet::from([q]);
            let mut todo = vec![q];
            let mut free = false;
            while let Some(x) = todo.pop() {
                for e in [(0, 1), (0, -1), (1, 0), (-1, 0)] {
                    let y = (x.0 + e.0, x.1 + e.1);
                    if self.get(y) == Some('.') {
                        free = true;
                    }
                    if self.get(y) == Some(foe) && group.insert(y) {
                        todo.push(y);
                    }
                }
            }
            if !free {
                gone.extend(group);
            }
        }
        let mark = if self.phase == "place" && self.r.place_mode == PLACE_MARK { 'x' } else { '.' };
        for &q in &gone {
            self.put(q, mark);
        }
        self.captured |= !gone.is_empty();
        !gone.is_empty()
    }

    fn over(&mut self, w: Option<usize>) {
        self.phase = "over";
        self.pending = 0;
        self.yielding = false;
        self.winner = Some(w);
    }

    fn few(&mut self, s: usize) -> bool {
        if self.count(s) < self.r.lose_below as usize {
            self.over(Some(1 - s));
            return true;
        }
        false
    }

    fn stuck(&mut self) {
        if self.steps(self.side).is_empty() {
            if self.r.stuck == STUCK_YIELD {
                self.side = 1 - self.side;
                self.yielding = true;
                self.pending = 1;
            } else if self.r.stuck == STUCK_PRESS && [0, 1].iter().any(|&s| !self.targets_of(s).is_empty()) {
                self.phase = "press";
                self.shut_in = Some(self.side);
                self.first_press = self.side;
                self.owed = [1, 1];
                self.press_by(self.side);
            } else {
                self.over(Some(1 - self.side));
            }
        }
    }

    fn act(&mut self, a: Act) {
        let place = |i: usize, w: i32| (i as i32 / w, i as i32 % w);
        let to = place(to_of(a), self.w());
        let s = self.side;
        self.made.clear();
        match a & KIND {
            PLACE => {
                self.put(to, NAME[s]);
                self.hand[s] -= 1;
                self.placed += 1;
                let made: Vec<(Vec<P>, u32)> = self.shapes(s).into_iter().filter(|x| x.0.contains(&to)).collect();
                let gain: u32 = made.iter().map(|x| x.1).sum();
                let idle = self.r.place_mode == PLACE_NONE;
                self.made = made.into_iter().map(|x| (x.0, if idle { 0 } else { x.1 }, false)).collect();
                if gain > 0 && self.first_form.is_none() {
                    self.first_form = Some(s);
                }
                if self.r.place_mode == PLACE_COUNT {
                    // Nobody will ever be owed more than there are stones, so the engine counts no further.
                    self.owed[s] = (self.owed[s] + gain).min(255);
                } else if self.r.place_mode != PLACE_NONE {
                    if self.r.surround > 0 {
                        self.surround(to);
                    }
                    self.pending = gain.min(self.targets().len() as u32);
                }
            }
            MOVE => {
                let from = place(from_of(a), self.w());
                self.put(from, '.');
                self.put(to, NAME[s]);
                let made: Vec<(Vec<P>, u32)> = self.shapes(s).into_iter().filter(|x| x.0.contains(&to)).collect();
                let mut gain = 0;
                let mut used = BTreeSet::new();
                for (ps, g) in made {
                    let denied = match self.r.repeat {
                        REPEAT_SAME_SHAPE => self.last_shapes[s].contains(&ps),
                        REPEAT_SAME_STONE => self.last_stone[s] == Some(from),
                        _ => false,
                    };
                    self.made.push((ps.clone(), g, denied));
                    if !denied {
                        gain += g;
                        used.insert(ps);
                    }
                }
                if gain > 0 {
                    self.last_shapes[s] = used;
                    self.last_stone[s] = Some(to);
                } else if self.last_stone[s] == Some(from) {
                    self.last_stone[s] = Some(to);
                }
                self.quiet += 1;
                if self.r.surround > 0 {
                    let any = self.surround(to);
                    if self.few(1 - s) {
                        return;
                    }
                    if any {
                        self.quiet = 0;
                    }
                }
                self.pending = gain.min(self.targets().len() as u32);
                if self.pending > 0 {
                    self.quiet = 0;
                }
            }
            _ => {
                if self.yielding {
                    self.put(to, '.');
                    self.yielding = false;
                    self.pending = 0;
                    if !self.few(s) {
                        self.side = 1 - s;
                        self.stuck();
                    }
                    return;
                }
                let mark = self.phase == "place" && self.r.place_mode == PLACE_MARK;
                self.put(to, if mark { 'x' } else { '.' });
                self.captured = true;
                self.pending -= 1;
                if self.last_stone[1 - s] == Some(to) {
                    self.last_stone[1 - s] = None;
                }
                if (self.phase == "move" || self.shut_in.is_some()) && self.few(1 - s) {
                    return;
                }
                if self.targets().is_empty() {
                    self.pending = 0;
                }
            }
        }
        if self.pending == 0 {
            self.next();
        }
    }

    fn next(&mut self) {
        match self.phase {
            "place" => {
                if self.hand[1 - self.side] > 0 {
                    self.side = 1 - self.side;
                }
                if self.hand == [0, 0] || self.open().is_empty() {
                    self.press();
                }
            }
            "press" => {
                let done = self.side;
                self.owed[done] = 0;
                if done == self.first_press && self.owed[1 - done] > 0 {
                    self.press_by(1 - done);
                } else {
                    self.begin_moving();
                }
            }
            _ => {
                self.side = 1 - self.side;
                if self.quiet >= self.r.quiet as u32 * 2 {
                    // Whatever is no longer there has been taken by the other side.
                    let taken = |s: usize| self.r.hand[1 - s] as usize - self.count(1 - s) as usize;
                    let (a, b) = match self.r.quiet_result {
                        QUIET_TAKEN => (taken(0), taken(1)),
                        _ => (self.count(0) as usize, self.count(1) as usize),
                    };
                    self.over((self.r.quiet_result > 0 && a != b).then_some((b > a) as usize));
                } else {
                    self.stuck();
                }
            }
        }
    }

    fn press(&mut self) {
        for p in self.points() {
            if self.get(p) == Some('x') {
                self.put(p, '.');
            }
        }
        self.phase = "press";
        let [a, b] = self.owed;
        self.owed = match (a, b) {
            (0, 0) => match self.r.press {
                PRESS_ALWAYS => [1, 1],
                PRESS_IF_NONE if !self.captured => [1, 1],
                _ => [0, 0],
            },
            (0, n) if self.r.press_bonus > 0 => [1, n + 1],
            (n, 0) if self.r.press_bonus > 0 => [n + 1, 1],
            _ => [a, b],
        };
        self.first_press = match self.r.press_first {
            0 => 0,
            1 => 1,
            _ => self.first_form.unwrap_or(1),
        };
        if self.owed[self.first_press] == 0 && self.owed != [0, 0] {
            self.first_press = 1 - self.first_press;
        }
        self.press_by(self.first_press);
    }

    fn press_by(&mut self, s: usize) {
        self.side = s;
        self.pending = self.owed[s].min(self.targets().len() as u32);
        if self.pending == 0 {
            self.next();
        }
    }

    fn begin_moving(&mut self) {
        self.phase = "move";
        self.quiet = 0;
        self.side = match (self.shut_in.take(), self.r.move_first) {
            (Some(s), _) => s,
            (_, 0) => 0,
            (_, 1) => 1,
            _ => self.first_press,
        };
        if !self.few(1 - self.side) && !self.few(self.side) {
            self.stuck();
        }
    }
}

fn agree(id: &str, g: &Game, n: &Naive, p: &Pos, step: usize) {
    let mut acts = Actions::new();
    p.actions(g, &mut acts);
    let mine: BTreeSet<Act> = acts.as_slice().iter().copied().collect();
    assert_eq!(mine.len(), acts.n, "{id} step {step}: duplicate actions");
    assert_eq!(mine, n.legal(), "{id} step {step}: legal actions differ in {}", n.phase);
    for q in 0..g.n {
        let want = [('.', 0), ('a', 1), ('b', 2), ('x', 3)].iter().find(|x| x.0 == n.cell[q / g.w][q % g.w]).unwrap().1;
        assert_eq!(p.cell(q), want, "{id} step {step}: point {q}");
    }
    let phase = match p.phase {
        Phase::Place => "place",
        Phase::Press => "press",
        Phase::Move => "move",
        Phase::Over => "over",
    };
    assert_eq!(phase, n.phase, "{id} step {step}");
    assert_eq!(p.pending as u32, n.pending, "{id} step {step}");
    // A point is refused exactly when no legal action starts there.
    let starts: BTreeSet<usize> = mine.iter().map(|&a| if a & KIND == MOVE { from_of(a) } else { to_of(a) }).collect();
    for q in 0..g.n {
        assert_eq!(p.refusal(g, q) == Refusal::None, starts.contains(&q), "{id} step {step}: refusal at point {q}");
    }
    if p.phase == Phase::Over {
        let w = match p.winner {
            DRAW => None,
            w => Some(w as usize),
        };
        assert_eq!(Some(w), n.winner, "{id} step {step}");
    } else {
        assert_eq!(p.side as usize, n.side, "{id} step {step}");
        assert_ne!(acts.n, 0, "{id} step {step}: no action but not over");
    }
}

/// Plays random games on both engines at once. Returns how they ended and how many captures there were.
fn compare(id: &str, rule: Rule, games: usize, rng: &mut Rng) -> ([usize; 4], usize) {
    let g = Game::new(rule);
    let (mut ends, mut takes) = ([0; 4], 0);
    for _ in 0..games {
        let mut p = Pos::new(&g);
        let mut n = Naive::new(rule);
        let mut node = Node::new(&g, p);
        let mut step = 0;
        agree(id, &g, &n, &p, step);
        while p.phase != Phase::Over {
            // Lean towards captures, otherwise random games rarely get anywhere.
            let mut acts = Actions::new();
            p.actions(&g, &mut acts);
            let good: Vec<Act> = acts.as_slice().iter().copied().filter(|&a| p.gain_of(&g, a) > 0).collect();
            let a = if !good.is_empty() && rng.below(3) > 0 { good[rng.below(good.len())] } else { acts.a[rng.below(acts.n)] };
            takes += (a & KIND == TAKE) as usize;
            let shown: BTreeSet<(BB, u32, bool)> = p.completes(&g, a).iter().map(|&(i, gain, barred)| (g.patterns[i as usize].mask, gain as u32, barred)).collect();
            let gain = p.gain_of(&g, a) as u32;
            for own in p.bb {
                let slow = (0..g.n).filter(|&q| !(own & bit(q)).any() && g.gain_at(own, q) > 0).fold(BB::NONE, |m, q| m | bit(q));
                assert_eq!(g.ripe(own), slow, "{id} step {step}: points that complete a shape");
            }
            node = node.child(&g, a);
            p.apply(&g, a);
            n.act(a);
            step += 1;
            let made: BTreeSet<(BB, u32, bool)> = n.made.iter().map(|x| (x.0.iter().fold(BB::NONE, |m, &q| m | bit(n.id(q))), x.1, x.2)).collect();
            assert_eq!(shown, made, "{id} step {step}: completed shapes");
            assert_eq!(gain, made.iter().filter(|x| !x.2).map(|x| x.1).sum::<u32>(), "{id} step {step}: gain");
            agree(id, &g, &n, &p, step);
            assert_eq!(node.pos, p);
            assert_eq!(Pos::load(&g, &p.save(&g)), Some(p), "{id} step {step}: saved position");
            let (fresh, k) = (Acc::new(&g.feats, &p), g.feats.active(p.phase));
            assert_eq!(node.acc.idx[0][..k], fresh.idx[0][..k], "{id}: running indices drifted");
            assert_eq!(node.acc.idx[1][..k], fresh.idx[1][..k]);
        }
        ends[p.end as usize] += 1;
    }
    (ends, takes)
}

/// The rule sets that this size of engine can play. The one for large boards can play them all.
fn sets() -> Vec<Preset> {
    presets().into_iter().filter(|p| p.engine.points() <= MAX_POINTS).collect()
}

#[test]
fn every_point_has_its_place_in_an_action() {
    for p in 0..MAX_POINTS {
        for q in 0..MAX_POINTS {
            let a = mk_move(p, q);
            assert_eq!((a & KIND, from_of(a), to_of(a)), (MOVE, p, q));
        }
        assert_eq!((to_of(at(p)), to_of(TAKE | at(p)), at(p) & KIND, (TAKE | at(p)) & KIND), (p, p, PLACE, TAKE));
    }
}

#[test]
fn both_engines_agree_on_every_rule_set() {
    let mut rng = Rng(20240305);
    for preset in sets() {
        let (ends, takes) = compare(&preset.id, preset.engine, if preset.engine.points() > 64 { 40 } else { GAMES }, &mut rng);
        println!("{:10} few {:3} stuck {:3} quiet {:3}  captures {}", preset.id, ends[1], ends[2], ends[3], takes);
        assert!(takes > 1000);
    }
}

#[test]
fn both_engines_agree_on_rule_sets_nobody_plays() {
    let mut rng = Rng(77);
    for k in 0..GAMES {
        let mut any = |n: usize| rng.below(n) as u8;
        let (cols, rows, no_corners) = (4 + any(LINES - 3), 4 + any(LINES - 3), any(2));
        let points = cols * rows - no_corners * 4;
        let rule = Rule {
            cols,
            rows,
            hand: [points.div_ceil(2), points / 2],
            center_first: any(2),
            no_corners,
            place_mode: any(4),
            press: any(3),
            press_bonus: any(2),
            press_first: any(3),
            move_first: any(3),
            slide: any(2),
            palace: any(2),
            square: any(3),
            line_edge: any(4),
            line_inner: any(4),
            diag: [any(3), any(3), any(3), any(3), any(3), any(3)],
            tiger_big: any(3),
            tiger_small: any(3),
            protect: any(3),
            lose_below: 2 + any(4),
            stuck: any(3),
            quiet: 3 + any(20),
            quiet_result: any(3),
            repeat: any(3),
            surround: any(2),
        };
        compare(&format!("random rule {k} {rule:?}"), rule, if points > 64 { 2 } else { 8 }, &mut rng);
    }
}

/// Packing rounds the weights, so evaluations move a little; a second round changes nothing.
#[test]
fn a_packed_network_plays_like_the_original() {
    for preset in sets() {
        let g = Game::new(preset.engine);
        let mut rng = Rng(9);
        let net = Net { w: (0..g.feats.weights()).map(|_| rng.below(6000) as i16 - 3000).collect() };
        let packed = net.pack(&g);
        let back = Net::unpack(&g, &packed).expect("a network for this rule set");
        assert_eq!(back.pack(&g), packed, "{}", preset.id);
        assert!(Net::unpack(&g, &packed[1..]).is_none());

        let craft = Net::crafted(&g);
        let small = Net::unpack(&g, &craft.pack(&g)).unwrap();
        // Every window is off by up to 2, some up and some down.
        let slack = 5.0 * (g.feats.n[0] as f32).sqrt();
        for _ in 0..20 {
            let mut p = Pos::new(&g);
            while p.phase != Phase::Over {
                let n = Node::new(&g, p);
                let (a, b) = (craft.eval(&g, &n, p.side as usize), small.eval(&g, &n, p.side as usize));
                assert!(((a - b) as f32).abs() < slack, "{}: {a} became {b}", preset.id);
                let a = random_action(&p, &g, &mut rng);
                p.apply(&g, a);
            }
        }
    }
}

/// Thirteen stones against eleven and three quiet moves left, after which stones are
/// counted: won, but a search that still had forty moves does not know that. It comes
/// first here, because what it leaves in the table once hid the win.
#[test]
fn the_search_minds_the_limit_on_quiet_moves() {
    let board = ".abbb b.aaa baaba abaab abbba".replace(' ', "");
    let stones = |c: char| board.char_indices().filter(|x| x.1 == c).fold(BB::NONE, |m, x| m | bit(x.0));
    let g = Game::new(Rule { quiet_result: QUIET_LEFT, ..game("wufang").rule });
    let net = Net::crafted(&g);
    let mut s = Searcher::new(18, clock);
    let [early, late] = [0, 37].map(|quiet| {
        let p = Pos { bb: [stones('a'), stones('b')], hand: [0, 0], placed: 25, phase: Phase::Move, quiet, ..Pos::new(&g) };
        let p = Pos::load(&g, &p.save(&g)).unwrap();
        s.think(&g, &net, &Node::new(&g, p), &Limits { depth: 8, nodes: 3_000_000, deadline: f64::MAX }, |_, _| {})[0].score
    });
    assert!(early < WON && late > WON, "{early} {late}");
}

/// All stones of both sides stand in squares and none can be taken. Two trained networks
/// once opened and closed theirs here for good, because a completed square ended the count
/// of quiet moves even when it took nothing.
#[test]
fn every_game_ends() {
    let g = game("xinjiang");
    let board = ".bb..aa bbb..aa bb...aa .b...aa bb...a. bb...aa bb...aa".replace(' ', "");
    let stones = |c: char| board.char_indices().filter(|x| x.1 == c).fold(BB::NONE, |m, x| m | bit(x.0));
    let p = Pos { bb: [stones('a'), stones('b')], hand: [0, 0], placed: 49, phase: Phase::Move, side: 1, ..Pos::new(&g) };
    let mut p = Pos::load(&g, &p.save(&g)).unwrap();
    let round = [mk_move(28, 21), mk_move(27, 34), mk_move(21, 28), mk_move(34, 27)];
    let mut moves = round.iter().cycle();
    for _ in 0..2 * g.rule.quiet {
        assert_eq!(p.phase, Phase::Move);
        p.apply(&g, *moves.next().unwrap());
    }
    assert_eq!((p.phase, p.end), (Phase::Over, END_QUIET));
}

#[test]
fn equal_positions_share_a_key_and_mirrors_share_an_evaluation() {
    let g = game("qifang");
    let net = Net::crafted(&g);
    let maps = symmetries(g.w, g.h);
    let mut rng = Rng(5);
    for _ in 0..50 {
        let mut p = Pos::new(&g);
        let mut twins: Vec<Pos> = maps.iter().map(|_| Pos::new(&g)).collect();
        for _ in 0..40 {
            let a = random_action(&p, &g, &mut rng);
            p.apply(&g, a);
            for (t, m) in twins.iter_mut().zip(&maps) {
                let b = match a & KIND {
                    MOVE => mk_move(m[from_of(a)], m[to_of(a)]),
                    k => k | at(m[to_of(a)]),
                };
                t.apply(&g, b);
            }
            let e = net.eval(&g, &Node::new(&g, p), p.side as usize);
            for t in &twins {
                assert_eq!(e, net.eval(&g, &Node::new(&g, *t), t.side as usize));
            }
        }
        assert_eq!(p.key(), twins[0].key());
    }
}
