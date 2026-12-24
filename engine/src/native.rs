//! Networks from files and match play, for the lab tools.

use super::eval::{Net, Node};
use super::pos::*;
use super::rules::*;
use super::search::*;
use super::Act;
pub use crate::tools::*;

pub fn game(id: &str) -> Game {
    Game::new(preset(id))
}

/// Full weights as the trainer writes them, or the packed form that ships.
pub fn load_net(path: &str, g: &Game) -> Net {
    let raw = std::fs::read(path).unwrap_or_else(|e| panic!("{path}: {e}"));
    if raw.len() == g.feats.weights() * 2 {
        return Net { w: raw.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect() };
    }
    Net::unpack(g, &raw).unwrap_or_else(|| panic!("{path} does not fit this rule set"))
}
pub fn save_net(path: &str, n: &Net) {
    std::fs::write(path, n.w.iter().flat_map(|w| w.to_le_bytes()).collect::<Vec<u8>>()).unwrap();
}

/// `material`, `craft`, or a file of trained weights.
pub fn open_net(name: &str, g: &Game) -> Net {
    match name {
        "material" => Net::material(g),
        "craft" => Net::crafted(g),
        path => load_net(path, g),
    }
}

pub fn random_action(p: &Pos, g: &Game, rng: &mut Rng) -> Act {
    let mut acts = Actions::new();
    p.actions(g, &mut acts);
    acts.a[rng.below(acts.n)]
}

/// Plays one game from `start`; returns the final position and the length in actions.
pub fn play(g: &Game, start: Pos, mut sides: [(&Net, &mut Searcher); 2], lim: impl Fn() -> Limits) -> (Pos, usize) {
    let mut p = start;
    let mut path: Vec<u64> = vec![];
    let mut len = 0;
    while p.phase != Phase::Over {
        let (net, s) = &mut sides[p.side as usize];
        s.path.clear();
        s.path.extend_from_slice(&path);
        let m = s.think(g, net, &Node::new(g, p), &lim(), |_, _| {});
        let act = m[0].action;
        if p.phase == Phase::Move && p.pending == 0 {
            path.push(p.key());
        }
        if p.pending > 0 {
            path.clear();
        }
        p.apply(g, act);
        len += 1;
    }
    (p, len)
}
