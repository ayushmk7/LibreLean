/-! One valid theorem beside one that Lean rejects. This file must fail to compile. -/

theorem validBesideError (n : Nat) : n ≤ n + 1 := by
  exact Nat.le_succ n

theorem invalidProof (n : Nat) : n + 1 ≤ n := by
  exact Nat.le_succ n
