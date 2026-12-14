/**
 * Directed rounding uses ceil (up), floor (down), trunc (toward zero) or
 * expand (away from zero). The half modes round to nearest and apply the
 * named rule only to ties. Half-even selects the even neighbor.
 */
export type RoundingMode = "ceil" | "floor" | "trunc" | "expand" |
  "halfCeil" | "halfFloor" | "halfTrunc" | "halfExpand" | "halfEven";

export const magnitude = (v: bigint) => v < 0n ? -v : v;
export const order = (a: bigint, b: bigint): -1 | 0 | 1 => a < b ? -1 : a > b ? 1 : 0;
export const ten = (scale: number) => 10n ** BigInt(scale);

export function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return magnitude(a);
}

/** Nonzero denominator. Without a mode, undefined signals an inexact quotient. */
export function quotient(n: bigint, d: bigint, mode?: RoundingMode): bigint | undefined {
  const q = n / d;
  const r = n % d;
  if (!r) return q;
  if (!mode) return undefined;
  const step = (n < 0n) === (d < 0n) ? 1n : -1n;
  if (mode.startsWith("half")) {
    const cmp = order(magnitude(r) * 2n, magnitude(d));
    if (cmp !== 0) return cmp < 0 ? q : q + step;
  }
  switch (mode) {
    case "ceil": case "halfCeil": return step > 0n ? q + step : q;
    case "floor": case "halfFloor": return step < 0n ? q + step : q;
    case "expand": case "halfExpand": return q + step;
    case "halfEven": return q % 2n === 0n ? q : q + step;
    case "trunc": case "halfTrunc": return q;
  }
}

/** Decode the actual binary64 value into a signed integer times 2^power. */
export function binary(v: number) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, v);
  const bits = view.getBigUint64(0);
  const exponent = Number((bits >> 52n) & 2047n);
  let n = bits & ((1n << 52n) - 1n);
  if (exponent) n += 1n << 52n;
  let power = (exponent || 1) - 1075;
  while (n && n % 2n === 0n) { n /= 2n; power++; }
  return { n: v < 0 ? -n : n, power: n ? power : 0 };
}

/** A reduced binary fraction must fit both the significand and exponent. */
export function exactNumber(n: bigint, d: bigint): number | undefined {
  if (!n) return 0;
  const factor = gcd(n, d);
  n /= factor;
  d /= factor;
  if ((d & (d - 1n)) !== 0n || d > (1n << 1074n)) return undefined;
  let power = 1 - d.toString(2).length;
  while (n % 2n === 0n && power < 1024) { n /= 2n; power++; }
  if (magnitude(n) >= 1n << 53n) return undefined;
  const result = Number(n) * 2 ** power;
  return Number.isFinite(result) ? result : undefined;
}
