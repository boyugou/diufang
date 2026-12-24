// Included by `lay.rs` twice, with `engine` for either size of board.

use diufang_engine::set::Set;
use engine::eval::{Acc, Net, Node};
use engine::native::*;
use engine::pos::lay::Flaw;
use engine::pos::*;
use engine::rules::*;
use engine::search::*;
use engine::{BB, MAX_POINTS};

/// The rule sets, and each of them with every way to place, to exchange and to be stuck.
fn rule_sets() -> Vec<Rule> {
    let mut out = vec![];
    for r in presets().into_iter().map(|p| p.engine).filter(|r| r.points() <= MAX_POINTS) {
        out.push(r);
        for k in 0..36 {
            out.push(Rule { place_mode: k % 4, press: k % 3, press_first: k / 3 % 3, move_first: k / 4 % 3, stuck: k / 12, press_bonus: k % 2, ..r });
        }
    }
    out
}

fn board(g: &Game, text: &str) -> Vec<u8> {
    let cells: Vec<u8> = text.chars().filter(|c| *c != ' ').map(|c| "·xoXO".chars().position(|k| k == c).unwrap() as u8).collect();
    assert_eq!(cells.len(), g.n);
    cells
}

/// Any position of a game laid out again goes on as the game did.
#[test]
fn a_position_laid_out_goes_on_as_in_play() {
    let mut rng = Rng(31);
    let mut seen = [0; 3];
    for rule in rule_sets() {
        let g = Game::new(rule);
        for _ in 0..4 {
            let mut p = Pos::new(&g);
            // Whose stone lay on a point last: a dead one does not say.
            let mut whose = vec![0; g.n];
            let mut before = Phase::Place;
            while p.phase != Phase::Over {
                let a = random_action(&p, &g, &mut rng);
                p.apply(&g, a);
                for (q, w) in whose.iter_mut().enumerate() {
                    if let c @ 1..=2 = p.cell(q) {
                        *w = c;
                    }
                }
                let begins = p.phase == Phase::Press && before == Phase::Place && !p.empty(&g).any();
                before = p.phase;
                if !begins && (p.pending > 0 || p.phase == Phase::Over) {
                    continue;
                }
                let cells: Vec<u8> = (0..g.n).map(|q| if p.cell(q) == 3 { whose[q] + 2 } else { p.cell(q) }).collect();
                let side = if begins && p.first_form != NONE { p.first_form } else { p.side };
                let laid = Pos::lay(&g, &cells, p.hand, side).unwrap_or_else(|why| panic!("{why:?} in {rule:?}"));
                let mut want = Pos { quiet: 0, last_used: [[NONE; 4]; 2], ..p };
                // The board does not say who made a shape first, or whether one has been broken since.
                want.first_form = laid.first_form;
                if p.phase != Phase::Place {
                    // Both are asked for only as long as stones are being placed.
                    want.placed = laid.placed;
                    want.captured_any = laid.captured_any;
                }
                assert_eq!(laid, want, "{rule:?}");
                assert_eq!(Pos::load(&g, &laid.save(&g)), Some(laid), "{rule:?}");
                seen[p.phase as usize] += 1;
            }
        }
    }
    assert!(seen.iter().all(|&n| n > 100), "{seen:?}");
}

#[test]
fn what_cannot_be_laid_out_is_refused() {
    let g = game("qifang");
    let lay = |g: &Game, text: &str, hand: [u8; 2], side: u8| Pos::lay(g, &board(g, text), hand, side);
    let bare = "······· ".repeat(7);
    assert_eq!(lay(&g, &bare, [0, 0], 0), Err((Flaw::Bare, 0)));
    assert_eq!(lay(&g, &bare, [25, 24], 0), Err((Flaw::Bare, 0)));

    let few = "xxxx··· ooo···· ······· ······· ······· ······· ·······";
    assert_eq!(lay(&g, few, [0, 0], 0), Err((Flaw::Few, 1)));
    assert!(lay(&g, few, [1, 1], 0).is_ok());
    assert_eq!(lay(&g, few, [21, 22], 0), Err((Flaw::Many, 1)));
    // A dead stone is one of its owner's as well, until placing is over.
    let dead = "xxxxX·· oooo··· ······· ······· ······· ······· ·······";
    assert_eq!(lay(&g, dead, [21, 20], 0), Err((Flaw::Many, 0)));
    assert_eq!(lay(&g, dead, [20, 20], 0).unwrap().dead, bit(4));
    assert_eq!(lay(&g, dead, [0, 0], 0).unwrap().dead, BB::NONE);
    // The side to go on has nothing in hand: the other one does.
    assert_eq!(lay(&g, dead, [0, 20], 0).unwrap().side, 1);

    // The first player is shut in a corner. Whether that loses is for the rule set to say.
    let shut = "xxo···· xxo···· oo····· ······· ······· ······· ·······";
    assert_eq!(lay(&g, shut, [0, 0], 0), Err((Flaw::Stuck, 0)));
    assert!(lay(&g, shut, [0, 0], 1).is_ok());
    let shut = "xxo··· xxo··· oo···· ······ ······ ······";
    let p = lay(&game("yanan"), shut, [0, 0], 0).unwrap();
    assert_eq!((p.phase, p.side, p.yielding), (Phase::Move, 1, true));
    let p = lay(&game("liuzhou"), shut, [0, 0], 0).unwrap();
    assert_eq!((p.phase, p.side, p.again), (Phase::Press, 0, true));

    // Every point taken: the exchange comes first, begun by whoever the rules or the player say.
    let full: String = (0..49).map(|i| if i % 2 == 0 { 'x' } else { 'o' }).collect();
    assert_eq!(lay(&g, &full, [0, 0], 0).map(|p| (p.phase, p.side, p.pending)), Ok((Phase::Press, 1, 1)));
    for side in 0..2 {
        let p = lay(&game("xinjiang"), &full, [0, 0], side).unwrap();
        assert_eq!((p.phase, p.side, p.pending), (Phase::Press, side, 1));
    }
}

/// Whatever a stranger writes into a link: once it is accepted, it can be searched and played
/// until somebody has won or nothing can be done, and the evaluation keeps its bearings.
#[test]
fn whatever_loads_can_be_played() {
    let mut rng = Rng(404);
    let mut searcher = Searcher::new(14, clock);
    let mut played = 0;
    for rule in rule_sets() {
        let g = Game::new(rule);
        let net = Net::crafted(&g);
        searcher.clear();
        for _ in 0..20 {
            let mut p = Pos::new(&g);
            for _ in 0..rng.below(2 * g.n) {
                if p.phase != Phase::Over {
                    let a = random_action(&p, &g, &mut rng);
                    p.apply(&g, a);
                }
            }
            let mut bytes = p.save(&g);
            for _ in 0..1 + rng.below(8) {
                let i = rng.below(bytes.len());
                bytes[i] = if i < 26 && rng.below(3) == 0 { rng.below(256) } else { rng.below(4) } as u8;
            }
            // Without the right number of stones hardly any would be accepted.
            for s in 0..2 {
                bytes[13 + s] = bytes[26..].iter().filter(|&&c| c as usize == s + 1).count() as u8;
            }
            let Some(p) = Pos::load(&g, &bytes) else { continue };
            // Our own code asks what a side could do if it were its turn, even without a stone in
            // hand. Nobody goes on from there: `setOut` in notation.ts sees to it.
            if p.phase == Phase::Place && p.pending == 0 && p.hand[p.side as usize] == 0 {
                continue;
            }
            let mut node = Node::new(&g, p);
            let mut length = 0;
            loop {
                let mut acts = Actions::new();
                node.pos.actions(&g, &mut acts);
                if acts.n == 0 {
                    break;
                }
                if length < 4 {
                    let best = searcher.think(&g, &net, &node, &Limits { depth: 3, nodes: 1000, deadline: f64::MAX }, |_, _| {});
                    assert!(acts.as_slice().contains(&best[0].action), "{bytes:?} in {rule:?}");
                }
                node = node.child(&g, acts.a[rng.below(acts.n)]);
                let (fresh, k) = (Acc::new(&g.feats, &node.pos), g.feats.active(node.pos.phase));
                assert_eq!(node.acc.idx[0][..k], fresh.idx[0][..k], "{bytes:?} in {rule:?}");
                assert_eq!(node.acc.idx[1][..k], fresh.idx[1][..k], "{bytes:?} in {rule:?}");
                length += 1;
                assert!(length < 20_000, "no end: {bytes:?} in {rule:?}");
            }
            played += 1;
        }
    }
    assert!(played > 1000, "only {played} were accepted");
}
