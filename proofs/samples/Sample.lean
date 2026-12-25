theorem inj_comp {A B C : Type} {f : A → B} {g : B → C}
    (hf : ∀ x y, f x = f y → x = y)
    (hg : ∀ x y, g x = g y → x = y) :
    ∀ x y, g (f x) = g (f y) → x = y := by
  intro x y h
  apply hf
  apply hg
  exact h

def IsPrime (p : Nat) : Prop :=
  2 ≤ p ∧ ∀ m, m ∣ p → m = 1 ∨ m = p

def fact : Nat → Nat
  | 0     => 1
  | n + 1 => (n + 1) * fact n

theorem fact_pos (n : Nat) : 0 < fact n := by
  induction n with
  | zero => decide
  | succ n ih => exact Nat.mul_pos (Nat.succ_pos n) ih

theorem dvd_fact {p n : Nat} (hp : 0 < p) (h : p ≤ n) : p ∣ fact n := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases e : p = n + 1
    · subst e; exact Nat.dvd_mul_right _ _
    · exact Nat.dvd_trans (ih (by omega)) (Nat.dvd_mul_left _ _)

theorem exists_prime_factor (n : Nat) (hn : 2 ≤ n) :
    ∃ p, IsPrime p ∧ p ∣ n := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    by_cases h : ∀ m, m ∣ n → m = 1 ∨ m = n
    · exact ⟨n, ⟨hn, h⟩, Nat.dvd_refl n⟩
    · have ⟨m, hm⟩ := Classical.not_forall.mp h
      have hd : m ∣ n := Classical.byContradiction fun c => hm (fun d => absurd d c)
      have hne : ¬(m = 1 ∨ m = n) := fun c => hm (fun _ => c)
      have hle := Nat.le_of_dvd (by omega) hd
      have h0 : m ≠ 0 := by
        intro c; subst c; have := Nat.eq_zero_of_zero_dvd hd; omega
      have ⟨p, hp, hpm⟩ := ih m (by omega) (by omega)
      exact ⟨p, hp, Nat.dvd_trans hpm hd⟩

theorem exists_prime_gt (n : Nat) : ∃ p, n < p ∧ IsPrime p := by
  have h2 : 2 ≤ fact n + 1 := Nat.succ_le_succ (fact_pos n)
  obtain ⟨p, hp, hdvd⟩ := exists_prime_factor (fact n + 1) h2
  refine ⟨p, ?_, hp⟩
  apply Nat.lt_of_not_le
  intro hle
  have h1 : p ∣ fact n := dvd_fact (Nat.lt_of_lt_of_le (by decide) hp.1) hle
  have h3 : p ∣ 1 := (Nat.dvd_add_right h1).mp hdvd
  have h4 : p ≤ 1 := Nat.le_of_dvd (by decide) h3
  exact absurd hp.1 (by omega)

def len {A : Type} : List A → Nat
  | []      => 0
  | _ :: xs => len xs + 1

def app {A : Type} : List A → List A → List A
  | [],      ys => ys
  | x :: xs, ys => x :: app xs ys

theorem len_app {A : Type} (xs ys : List A) :
    len (app xs ys) = len xs + len ys := by
  induction xs with
  | nil =>
    simp only [app, len]
    omega
  | cons x xs ih =>
    simp only [app, len]
    rw [ih]
    omega
