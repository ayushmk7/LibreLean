private theorem even_of_sq_even {n : Nat} (h : 2 ∣ n * n) : 2 ∣ n := by
  have hmod : n % 2 = 0 ∨ n % 2 = 1 := by omega
  rcases hmod with h0 | h1
  · omega
  · rcases h with ⟨m, hm⟩
    have : (n * n) % 2 = 1 := by
      rw [Nat.mul_mod, h1]
    omega

theorem no_coprime_sq_eq_two_mul_sq (a b : Nat)
    (hcop : Nat.Coprime a b) (heq : a * a = 2 * (b * b)) : False := by
  have ha : 2 ∣ a := even_of_sq_even ⟨b * b, heq⟩
  rcases ha with ⟨k, rfl⟩
  have hb_sq : b * b = 2 * (k * k) := by omega
  have hb : 2 ∣ b := even_of_sq_even ⟨k * k, hb_sq⟩
  have hgcd : 2 ∣ Nat.gcd a b := Nat.dvd_gcd ⟨k, rfl⟩ hb
  rw [hcop] at hgcd
  omega
