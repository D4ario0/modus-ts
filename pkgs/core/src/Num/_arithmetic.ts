export const ten = (scale: number) => 10n ** BigInt(scale);

export type RoundingMode = "floor" | "ceil" | "nearest";

/** Divide by a positive integer. Nearest rounds ties toward positive infinity. */
export function quotient(x: bigint, y: bigint, mode: RoundingMode): bigint {
  const q = x / y;
  const r = x % y;
  if (r === 0n) return q;
  if (mode === "floor") return r < 0n ? q - 1n : q;
  if (mode === "ceil") return r > 0n ? q + 1n : q;
  if (2n * r >= y) return q + 1n;
  return 2n * r < -y ? q - 1n : q;
}
