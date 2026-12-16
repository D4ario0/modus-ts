/** @internal Shared bigint helpers. */

/** How to pick a neighbour when a quotient is not exact. Follows `java.math.RoundingMode`. */
export type Rounding =
  | "down"      // toward zero
  | "up"        // away from zero
  | "floor"     // toward negative infinity
  | "ceil"      // toward positive infinity
  | "halfUp"    // nearest, ties away from zero
  | "halfDown"  // nearest, ties toward zero
  | "halfEven"; // nearest, ties to the even neighbour

export const abs = (n: bigint) => (n < 0n ? -n : n);

export const pow10 = (n: number) => 10n ** BigInt(n);

export function gcd(a: bigint, b: bigint): bigint {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Divide by a nonzero divisor and round the quotient to an integer. */
export function divRound(n: bigint, d: bigint, mode: Rounding): bigint {
  const q = n / d;
  const r = n % d;
  if (r === 0n) return q;
  const sign = n < 0n !== d < 0n ? -1n : 1n;
  switch (mode) {
    case "down": return q;
    case "up": return q + sign;
    case "floor": return sign < 0n ? q - 1n : q;
    case "ceil": return sign > 0n ? q + 1n : q;
  }
  const twice = 2n * abs(r);
  const half = abs(d);
  if (twice > half) return q + sign;
  if (twice < half) return q;
  if (mode === "halfUp") return q + sign;
  if (mode === "halfDown") return q;
  return q % 2n === 0n ? q : q + sign;
}
