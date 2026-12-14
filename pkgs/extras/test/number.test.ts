import assert from "node:assert/strict";
import { test } from "node:test";
import { Num, type Result } from "modus.ts";
import * as Math from "@modus.ts/extras/Math";
import * as Checksum from "@modus.ts/extras/Checksum";
import * as FixedPoint from "@modus.ts/extras/FixedPoint";

const max = Number.MAX_SAFE_INTEGER;

const invalid = <T>(r: Result<T, Num.InvalidNumberError>, parameter: string) => {
  assert.ok(r.isErr());
  assert.ok(r.error instanceof Num.InvalidNumberError);
  assert.equal(r.error._tag, "Num.InvalidNumberError");
  assert.equal(r.error.parameter, parameter);
};

test("formatFixed places the decimal without floating-point division", () => {
  assert.equal(FixedPoint.formatFixed(115, 2).unwrap(), "1.15");
  assert.equal(FixedPoint.formatFixed(333_333, 6).unwrap(), "0.333333");
  assert.equal(FixedPoint.formatFixed(-5, 2).unwrap(), "-0.05");
  assert.equal(FixedPoint.formatFixed(100, 2).unwrap(), "1.00");
  assert.equal(FixedPoint.formatFixed(-42, 0).unwrap(), "-42");
  assert.equal(FixedPoint.formatFixed(max, 2).unwrap(), "90071992547409.91");
  invalid(FixedPoint.formatFixed(max + 1, 1), "scaled");
  for (const d of [-1, 1.5, max]) invalid(FixedPoint.formatFixed(1, d), "decimals");
});

test("largest remainders win, with stable ties and exact totals", () => {
  const shares = Math.largestRemainderShares;
  assert.deepEqual(shares([], 1, 0).unwrap(), []);
  assert.deepEqual(shares(Object.freeze([100, 100, 100]), 3, 100).unwrap(), [34, 33, 33]);
  assert.deepEqual(shares([11, 19, 20], 10, 5).unwrap(), [1, 2, 2]);
  assert.deepEqual(shares([max, max], 2, max).unwrap(), [2 ** 52, 2 ** 52 - 1]);
  invalid(shares([], 2, 1), "total");
  invalid(shares([10, 11], 10, 4), "total");
  invalid(shares([10, 11], 10, 1), "total");
  invalid(shares([1], 0, 1), "divisor");
  invalid(shares([1], 2, 0.5), "total");
  for (const value of [-1, 0.5, Infinity, max + 1]) invalid(shares([value], 1, 1), "exact");
});

test("fixed parsing scales exactly and bounds padding before allocation", () => {
  for (const n of [-max, -115, 0, 1, max]) {
    for (const places of [0, 2, 6, 20]) {
      assert.equal(FixedPoint.parseFixed(FixedPoint.formatFixed(n, places).unwrap(), places).unwrap(), n);
    }
  }
  assert.equal(FixedPoint.parseFixed("1.2", 2).unwrap(), 120);
  assert.equal(FixedPoint.parseFixed("0", max).unwrap(), 0);
  for (const text of ["1.234", "1.200", "1e2", "1.", "90071992547409.92"]) {
    const r = FixedPoint.parseFixed(text, 2);
    assert.ok(r.isErr() && r.error instanceof Num.ParseError);
  }
  assert.ok(FixedPoint.parseFixed("1", max).isErr());
  const r = FixedPoint.parseFixed("1", -1);
  assert.ok(r.isErr() && r.error instanceof Num.InvalidNumberError);
});

test("modulo complement handles negative sums and exact multiples", () => {
  for (const sum of [-max, -27, -20, -1, 0, 1, 20, 27, max]) {
    for (const modulus of [1, 10, max]) {
      const complement = Checksum.moduloComplement(sum, modulus).unwrap();
      assert.ok(complement >= 0 && complement < modulus);
      assert.equal((BigInt(sum) + BigInt(complement)) % BigInt(modulus), 0n);
    }
  }
  assert.equal(Checksum.moduloComplement(-20, 10).unwrap(), 0);
});

test("invalid checksum operands identify the failing parameter", () => {
  for (const v of [0.1, max + 1, Infinity, NaN]) {
    invalid(Checksum.moduloComplement(v, 1), "sum");
  }
  for (const v of [0, -1, 0.1, max + 1, Infinity, NaN]) {
    invalid(Checksum.moduloComplement(2, v), "modulus");
  }
});
