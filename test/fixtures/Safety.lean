/-! Fixtures for the safety checks. Compiles with warnings and no errors. -/

-- Check 8: `h` is never used.
theorem unusedHyp (n : Nat) (h : n % 2 = 0) : n ≤ n + 1 := by
  omega

-- Check 9: no `n` satisfies `h`, so this is true of nothing.
theorem impossibleHyp (n : Nat) (h : n < 0) : n = n + 1 := by
  omega

-- Check 10: truncated subtraction, rounded division and a possibly zero denominator.
theorem numericTraps (n d : Nat) :
    (2 - 3 : Nat) = 0 ∧ (3 / 2 : Nat) = 1 ∧ (-3 / 2 : Int) = -2 ∧ n / d ≤ n := by
  refine ⟨?_, ?_, ?_, ?_⟩
  · decide
  · decide
  · decide
  · exact Nat.div_le_self n d

-- Check 11: an extra axiom, a direct gap and an inherited gap.
axiom customAxiom : ∀ n : Nat, n * 0 = 0 → n = n

theorem extraAxiom (n : Nat) : n = n := by
  exact customAxiom n (Nat.mul_zero n)

theorem admittedGap (n : Nat) : n + 0 = n := by
  sorry

theorem inheritedGap (n : Nat) : n = n + 0 := by
  exact (admittedGap n).symm

-- Check 12: the statement names only `quadruple`, which rests on `double`.
def double (n : Nat) : Nat := n + n

def quadruple (n : Nat) : Nat := double (double n)

theorem usesDefinition (n : Nat) : quadruple n = 4 * n := by
  simp only [quadruple, double]
  omega

-- A valid proof with no tactic steps.
theorem termOnly (p q : Prop) (h : p ∧ q) : q ∧ p := ⟨h.2, h.1⟩

-- No template can know this tactic.
macro "mystery_close" : tactic => `(tactic| assumption)

theorem unknownTactic (p : Prop) (h : p) : p := by
  mystery_close

theorem nestedHave (a b c : Nat) (hab : a ≤ b) (hbc : b ≤ c) : a ≤ c + 1 := by
  have hac : a ≤ c := by
    have hcopy : a ≤ b := hab
    exact Nat.le_trans hcopy hbc
  exact Nat.le_succ_of_le hac

-- The outline folds `intro h` (`h` is used once), but the visible `have` needs `h`.
theorem foldedDependency (p q : Prop) : p ∧ q → q := by
  intro h
  have hq : q := h.2
  exact hq

-- A linear proof outside the original sample.
theorem injOfComp {A B C : Type} {f : A → B} {g : B → C}
    (hgf : ∀ x y, g (f x) = g (f y) → x = y) :
    ∀ x y, f x = f y → x = y := by
  intro x y h
  apply hgf
  rw [h]
