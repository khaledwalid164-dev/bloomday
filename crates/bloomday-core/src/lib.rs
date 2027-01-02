#![forbid(unsafe_code)]

//! BloomDay zero-dependency formally verifiable core primitives:
//! - [`Hlc`]: Hybrid Logical Clock with strict total lexicographic order
//! - [`LwwReg`] & [`lww_merge`]: Associative, commutative, idempotent LWW register join
//! - [`split_minor_units`]: Overflow-safe `u128` largest-remainder monetary allocation

/// Hybrid Logical Clock with strict total ordering `(physical_ms, logical, node_id)`.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Ord, PartialOrd, Hash)]
pub struct Hlc {
    pub physical_ms: u64,
    pub logical: u32,
    pub node_id: u64,
}

impl Hlc {
    pub const fn new(physical_ms: u64, logical: u32, node_id: u64) -> Self {
        Self {
            physical_ms,
            logical,
            node_id,
        }
    }
}

/// Last-Write-Wins register whose merge forms a bounded join-semilattice over `(hlc, value)`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LwwReg<T: Clone + Ord> {
    pub hlc: Hlc,
    pub value: T,
}

impl<T: Clone + Ord> LwwReg<T> {
    pub const fn new(hlc: Hlc, value: T) -> Self {
        Self { hlc, value }
    }
}

/// Symmetric LWW join: highest [`Hlc`] wins; ties break deterministically by `Ord` on `value`.
///
/// Satisfies for all `a, b, c`:
/// - Commutativity: `lww_merge(a, b) == lww_merge(b, a)`
/// - Associativity: `lww_merge(lww_merge(a, b), c) == lww_merge(a, lww_merge(b, c))`
/// - Idempotence:   `lww_merge(a, a) == a`
pub fn lww_merge<T: Clone + Ord>(a: &LwwReg<T>, b: &LwwReg<T>) -> LwwReg<T> {
    match a.hlc.cmp(&b.hlc) {
        core::cmp::Ordering::Greater => a.clone(),
        core::cmp::Ordering::Less => b.clone(),
        core::cmp::Ordering::Equal => {
            if a.value >= b.value {
                a.clone()
            } else {
                b.clone()
            }
        }
    }
}

#[inline]
fn mul_u128_wide(a: u128, b: u128) -> (u128, u128) {
    let mask = 0xffff_ffff_ffff_ffff_u128;
    let a_lo = a & mask;
    let a_hi = a >> 64;
    let b_lo = b & mask;
    let b_hi = b >> 64;

    let p0 = a_lo * b_lo;
    let p1 = a_lo * b_hi;
    let p2 = a_hi * b_lo;
    let p3 = a_hi * b_hi;

    let mid = (p0 >> 64) + (p1 & mask) + (p2 & mask);
    let lo = (p0 & mask) | (mid << 64);
    let hi = p3 + (p1 >> 64) + (p2 >> 64) + (mid >> 64);
    (hi, lo)
}

#[inline]
fn div_rem_u256_by_u128(hi: u128, lo: u128, d: u128) -> (u128, u128) {
    debug_assert!(d > 0 && hi < d);
    let mut rem = hi;
    let mut quot = 0u128;
    let mut i = 128u32;
    while i > 0 {
        i -= 1;
        let carry = rem >> 127;
        rem = (rem << 1) | ((lo >> i) & 1);
        if carry != 0 || rem >= d {
            rem = rem.wrapping_sub(d);
            quot |= 1u128 << i;
        }
    }
    (quot, rem)
}

/// Allocate `total_minor` across `weights` using the largest-remainder method with exact
/// 256-bit intermediate products so no valid `u128` input can overflow.
///
/// Returns `None` if `weights` is empty, the weight sum overflows `u128`, or the weight sum is `0`.
pub fn split_minor_units(total_minor: u128, weights: &[u128]) -> Option<Vec<u128>> {
    if weights.is_empty() {
        return None;
    }
    let mut weight_sum = 0u128;
    for &w in weights {
        weight_sum = weight_sum.checked_add(w)?;
    }
    if weight_sum == 0 {
        return None;
    }

    let mut shares = Vec::with_capacity(weights.len());
    let mut remainders = Vec::with_capacity(weights.len());
    let mut base_sum = 0u128;

    for (idx, &w) in weights.iter().enumerate() {
        let (hi, lo) = mul_u128_wide(total_minor, w);
        let (q, r) = div_rem_u256_by_u128(hi, lo, weight_sum);
        base_sum = base_sum.checked_add(q)?;
        shares.push(q);
        remainders.push((idx, r));
    }

    let leftover = total_minor.checked_sub(base_sum)?;
    remainders.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

    let count = usize::try_from(leftover).ok()?;
    if count > shares.len() {
        return None;
    }
    for &(idx, _) in remainders.iter().take(count) {
        shares[idx] = shares[idx].checked_add(1)?;
    }
    Some(shares)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hlc_total_order_is_lexicographic() {
        let a = Hlc::new(100, 0, 1);
        let b = Hlc::new(100, 0, 2);
        let c = Hlc::new(100, 1, 0);
        let d = Hlc::new(101, 0, 0);
        assert!(a < b && b < c && c < d);
    }

    #[test]
    fn lww_merge_satisfies_crdt_laws() {
        let samples = [
            LwwReg::new(Hlc::new(10, 0, 1), "alpha"),
            LwwReg::new(Hlc::new(10, 0, 1), "beta"),
            LwwReg::new(Hlc::new(10, 1, 0), "gamma"),
            LwwReg::new(Hlc::new(20, 0, 9), ""),
            LwwReg::new(Hlc::new(0, 0, 0), "zero"),
        ];
        for a in &samples {
            assert_eq!(&lww_merge(a, a), a, "idempotence failed");
            for b in &samples {
                assert_eq!(lww_merge(a, b), lww_merge(b, a), "commutativity failed");
                for c in &samples {
                    assert_eq!(
                        lww_merge(&lww_merge(a, b), c),
                        lww_merge(a, &lww_merge(b, c)),
                        "associativity failed"
                    );
                }
            }
        }
    }

    #[test]
    fn split_minor_units_conserves_total_and_handles_edge_cases() {
        assert_eq!(split_minor_units(100, &[]), None);
        assert_eq!(split_minor_units(100, &[0, 0]), None);
        assert_eq!(split_minor_units(100, &[u128::MAX, 1]), None);

        assert_eq!(split_minor_units(100, &[1, 1, 1]), Some(vec![34, 33, 33]));
        assert_eq!(split_minor_units(0, &[3, 7]), Some(vec![0, 0]));
        assert_eq!(split_minor_units(10, &[0, 2, 3]), Some(vec![0, 4, 6]));
        assert_eq!(split_minor_units(1000, &[1, 2, 5, 7]), Some(vec![67, 133, 333, 467]));
        let eq = split_minor_units(1000, &[1, 2, 5, 7]).unwrap();
        assert_eq!(eq.iter().sum::<u128>(), 1000);
    }

    #[test]
    fn split_minor_units_overflow_safe_near_u128_max() {
        let total = u128::MAX;
        let weights = [1u128, 2, 3];
        let shares = split_minor_units(total, &weights).expect("must not overflow");
        let sum = shares.iter().try_fold(0u128, |acc, &x| acc.checked_add(x));
        assert_eq!(sum, Some(total));

        let big_w = [u128::MAX / 4, u128::MAX / 4, u128::MAX / 4];
        let big_shares = split_minor_units(total, &big_w).expect("huge weights must not overflow");
        let big_sum = big_shares.iter().try_fold(0u128, |acc, &x| acc.checked_add(x));
        assert_eq!(big_sum, Some(total));
        assert_eq!(big_shares[0], big_shares[1]);
        assert_eq!(big_shares[1], big_shares[2]);
    }
}

#[cfg(kani)]
mod kani_proofs {
    use super::*;

    fn any_reg() -> LwwReg<u8> {
        LwwReg::new(Hlc::new(kani::any(), kani::any(), kani::any()), kani::any())
    }

    #[kani::proof]
    fn prove_lww_idempotent() {
        let a = any_reg();
        assert_eq!(lww_merge(&a, &a), a);
    }

    #[kani::proof]
    fn prove_lww_commutative() {
        let a = any_reg();
        let b = any_reg();
        assert_eq!(lww_merge(&a, &b), lww_merge(&b, &a));
    }

    #[kani::proof]
    fn prove_lww_associative() {
        let a = any_reg();
        let b = any_reg();
        let c = any_reg();
        assert_eq!(lww_merge(&lww_merge(&a, &b), &c), lww_merge(&a, &lww_merge(&b, &c)));
    }

    #[kani::proof]
    #[kani::unwind(4)]
    fn prove_split_minor_units_conservation_3() {
        let total: u128 = kani::any();
        let w0: u64 = kani::any();
        let w1: u64 = kani::any();
        let w2: u64 = kani::any();
        let weights = [u128::from(w0), u128::from(w1), u128::from(w2)];
        if let Some(shares) = split_minor_units(total, &weights) {
            assert_eq!(shares.len(), 3);
            let sum = shares[0].checked_add(shares[1]).and_then(|s| s.checked_add(shares[2]));
            assert_eq!(sum, Some(total));
        }
    }
}
