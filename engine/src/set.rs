//! Sets of points, one bit for each. A small board fits into one machine word, a large one into four.

use std::ops::{BitAnd, BitAndAssign, BitOr, BitOrAssign, BitXor, BitXorAssign, Not, Shl, Shr};

pub trait Set: Copy + Eq {
    const NONE: Self;
    /// The point `p` alone.
    fn of(p: usize) -> Self;
    fn any(self) -> bool;
    fn len(self) -> u32;
    /// Takes the first point out of the set.
    fn pop(&mut self) -> usize;
    /// The first point alone.
    fn first(self) -> Self;
    /// Not more than one point.
    fn single(self) -> bool;
    fn bytes(self) -> [u8; 32];
    /// The set in one word, for telling sets apart. Of a small board it is the set itself.
    fn word(self) -> u64;
}

impl Set for u64 {
    const NONE: u64 = 0;
    #[inline(always)]
    fn of(p: usize) -> u64 {
        1 << p
    }
    #[inline(always)]
    fn any(self) -> bool {
        self != 0
    }
    #[inline(always)]
    fn len(self) -> u32 {
        self.count_ones()
    }
    #[inline(always)]
    fn pop(&mut self) -> usize {
        let p = self.trailing_zeros() as usize;
        *self &= *self - 1;
        p
    }
    #[inline(always)]
    fn first(self) -> u64 {
        self & self.wrapping_neg()
    }
    #[inline(always)]
    fn single(self) -> bool {
        self & self.wrapping_sub(1) == 0
    }
    fn bytes(self) -> [u8; 32] {
        Wide([self, 0, 0, 0]).bytes()
    }
    fn word(self) -> u64 {
        self
    }
}

/// Up to 256 points.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Default)]
pub struct Wide(pub [u64; 4]);

impl Set for Wide {
    const NONE: Wide = Wide([0; 4]);
    #[inline(always)]
    fn of(p: usize) -> Wide {
        let mut w = [0; 4];
        w[p >> 6 & 3] = 1 << (p & 63);
        Wide(w)
    }
    #[inline(always)]
    fn any(self) -> bool {
        self.0[0] | self.0[1] | self.0[2] | self.0[3] != 0
    }
    #[inline(always)]
    fn len(self) -> u32 {
        self.0.iter().map(|w| w.count_ones()).sum()
    }
    #[inline(always)]
    fn pop(&mut self) -> usize {
        for (i, w) in self.0.iter_mut().enumerate() {
            if *w != 0 {
                return i << 6 | w.pop();
            }
        }
        unreachable!("the set is empty")
    }
    #[inline(always)]
    fn first(mut self) -> Wide {
        if self.any() { Wide::of(self.pop()) } else { self }
    }
    #[inline(always)]
    fn single(self) -> bool {
        self.len() < 2
    }
    fn bytes(self) -> [u8; 32] {
        let mut out = [0; 32];
        for (to, w) in out.chunks_exact_mut(8).zip(self.0) {
            to.copy_from_slice(&w.to_le_bytes());
        }
        out
    }
    fn word(self) -> u64 {
        self.0.iter().fold(0, |x, w| (x ^ w).wrapping_mul(0x9E37_79B9_7F4A_7C15).rotate_left(29))
    }
}

macro_rules! each {
    ($op:ident $f:ident, $assign:ident $g:ident, $x:tt) => {
        impl $op for Wide {
            type Output = Wide;
            #[inline(always)]
            fn $f(self, o: Wide) -> Wide {
                let (a, b) = (self.0, o.0);
                Wide([a[0] $x b[0], a[1] $x b[1], a[2] $x b[2], a[3] $x b[3]])
            }
        }
        impl $assign for Wide {
            #[inline(always)]
            fn $g(&mut self, o: Wide) {
                *self = *self $x o;
            }
        }
    };
}
each!(BitAnd bitand, BitAndAssign bitand_assign, &);
each!(BitOr bitor, BitOrAssign bitor_assign, |);
each!(BitXor bitxor, BitXorAssign bitxor_assign, ^);

impl Not for Wide {
    type Output = Wide;
    #[inline(always)]
    fn not(self) -> Wide {
        Wide(self.0.map(|w| !w))
    }
}

/// By less than a word, which is all that a board needs: one line down is 15 bits at the most.
impl Shl<usize> for Wide {
    type Output = Wide;
    #[inline(always)]
    fn shl(self, n: usize) -> Wide {
        debug_assert!((1..64).contains(&n));
        let a = self.0;
        Wide([a[0] << n, a[1] << n | a[0] >> (64 - n), a[2] << n | a[1] >> (64 - n), a[3] << n | a[2] >> (64 - n)])
    }
}
impl Shr<usize> for Wide {
    type Output = Wide;
    #[inline(always)]
    fn shr(self, n: usize) -> Wide {
        debug_assert!((1..64).contains(&n));
        let a = self.0;
        Wide([a[0] >> n | a[1] << (64 - n), a[1] >> n | a[2] << (64 - n), a[2] >> n | a[3] << (64 - n), a[3] >> n])
    }
}
