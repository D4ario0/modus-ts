import { test } from "node:test";
import assert from "node:assert/strict";
import { BigInt as I, BigDecimal as D, Rational as R, type RoundingMode, isPanic } from "modus.ts";
import * as integers from "modus.ts/num/BigInt";
import * as decimals from "modus.ts/num/BigDecimal";
import * as ratios from "modus.ts/num/Rational";

const d = (s: string) => D.parse(s).unwrap();
const r = (s: string) => R.parse(s).unwrap();
const text = (x: D.BigDecimal) => D.format(x);
const fraction = (x: R.Rational) => R.format(x);

test("public exports, immutable values and type guards", () => {
  assert.equal(I, integers);
  assert.equal(D, decimals);
  assert.equal(R, ratios);
  assert.ok(D.isBigDecimal(d("1")) && Object.isFrozen(d("1")));
  assert.ok(R.isRational(r("1")) && Object.isFrozen(r("1")));
  assert.ok(!D.isBigDecimal({ coefficient: 1n, scale: 0 }));
  assert.ok(!R.isRational({ numerator: 1n, denominator: 0n }));
  assert.ok(I.isBigInt(1n) && !I.isBigInt(1));
});

test("bigint validation, division and aggregation", () => {
  assert.equal(I.parse("9007199254740993").unwrap(), 9007199254740993n);
  assert.ok(I.toNumber(2n ** 53n).isErr() && I.fromNumber(1.2).isErr());
  assert.equal(I.divide(-7n, 3n).unwrap(), -2n);
  assert.equal(I.divideRoundHalfCeil(5n, 2n).unwrap(), 3n);
  assert.equal(I.remainder(-7n, 3n).unwrap(), -1n);
  assert.equal(I.modulo(-7n, 3n).unwrap(), 2n);
  assert.equal(I.moduloComplement(-7n, 3n).unwrap(), 1n);
  assert.equal(I.sumBy([1, 2], BigInt), 3n);
  assert.equal(I.product([]), 1n);
  assert.ok(I.sqrt(-1n).isErr() && I.pow(2n, -1n).isErr());
  assert.ok(I.divide(1n, 0n).isErr() && I.modulo(1n, -2n).isErr());
});

test("integer roots, powers, gcd and lcm obey exact bounds", () => {
  for (let i = 1n; i <= 128n; i++) {
    const n = (1n << i) + i;
    const root = I.sqrt(n).unwrap();
    assert.ok(root * root <= n && (root + 1n) ** 2n > n);
    const power = I.nextPow2(n).unwrap();
    assert.ok(I.isPowerOfTwo(power) && power >= n && power / 2n < n);
    assert.equal(I.gcd(-n, i) * I.lcm(n, i).unwrap(), n * i);
  }
});

test("strict parsing, bounded scales, signed denominators and canonical zero", () => {
  for (const s of ["", " ", "0x10", "1 2", "1e", "Infinity", "NaN", "."]) {
    assert.ok(I.parse(s).isErr() && D.parse(s).isErr() && R.parse(s).isErr());
  }
  assert.equal(text(d("-.25e2")), "-25");
  assert.equal(text(d("1.2300")), "1.2300");
  assert.equal(D.toExponential(d("0.00400")), "4.00e-3");
  assert.equal(D.normalize(d("100.00")).scale, -2);
  assert.ok(D.parse("1e10001").isErr() && D.make(1n, 0.5).isErr());
  assert.ok(D.multiply(d("1e-10000"), d("0.1")).isErr());
  assert.equal(fraction(r("6/-8")), "-3/4");
  assert.equal(fraction(r("0/-99")), "0");
  assert.equal(fraction(r("1.20e-1")), "3/25");
  assert.ok(R.parse("1/0").isErr() && R.reciprocal(r("0")).isErr());
  assert.ok(R.pow(r("0"), -1).isErr());
  assert.equal(fraction(R.pow(r("-2/3"), -3).unwrap()), "-27/8");
});

test("finite binary64 values round trip exactly, including subnormals", () => {
  for (const n of [0, 0.1, -1.25, Number.MIN_VALUE, Number.MAX_VALUE, 2 ** -1022, Math.PI]) {
    const decimal = D.fromNumber(n).unwrap();
    const ratio = R.fromNumber(n).unwrap();
    assert.equal(D.toNumber(decimal).unwrap(), n);
    assert.equal(R.toNumber(ratio).unwrap(), n);
    assert.ok(R.equals(R.fromBigDecimal(decimal), ratio));
    assert.ok(D.equals(R.toBigDecimal(ratio).unwrap(), decimal));
  }
  assert.ok(D.toNumber(d("0.1")).isErr() && R.toNumber(r("1/3")).isErr());
  assert.ok(D.fromNumber(NaN).isErr() && R.fromNumber(Infinity).isErr());
});

test("exact decimal division, scaling and signed residues", () => {
  assert.equal(text(D.add(d("0.1"), d("0.2"))), "0.3");
  assert.equal(text(D.divide(d("1"), d("-8")).unwrap()), "-0.125");
  assert.equal(text(D.remainder(d("-0.7"), d("0.2")).unwrap()), "-0.1");
  assert.equal(text(D.modulo(d("-0.7"), d("0.2")).unwrap()), "0.1");
  assert.equal(D.formatFixed(d("1.2"), 3).unwrap(), "1.200");
  assert.ok(D.formatFixed(d("1.23"), 1).isErr());
  assert.ok(D.divide(d("1"), d("0")).isErr());
  const third = D.divide(d("1"), d("3"));
  assert.ok(third.isErr() && third.error instanceof D.PrecisionLossError);
  const options = { scale: 3, roundingMode: "halfEven" } as const;
  assert.equal(text(R.toBigDecimal(r("2/3"), options).unwrap()), "0.667");
  assert.equal(text(D.divide(d("2"), d("3"), options).unwrap()), "0.667");
  assert.equal(text(D.round(d("250"), -2, "halfEven").unwrap()), "200");
});

test("all nine rounding policies agree across fractions and decimals", () => {
  const ties: Record<RoundingMode, [bigint, bigint]> = {
    ceil: [3n, -2n], floor: [2n, -3n], trunc: [2n, -2n], expand: [3n, -3n],
    halfCeil: [3n, -2n], halfFloor: [2n, -3n], halfTrunc: [2n, -2n],
    halfExpand: [3n, -3n], halfEven: [2n, -2n],
  };
  for (const mode of Object.keys(ties) as RoundingMode[]) {
    for (const [i, v] of ["2.5", "-2.5"].entries()) {
      assert.equal(R.round(r(v), mode), ties[mode][i]);
      assert.equal(D.toBigInt(d(v), mode).unwrap(), ties[mode][i]);
    }
  }
  assert.equal(R.round(r("-7/2"), "halfEven"), -4n);
  assert.equal(D.toBigInt(d("2.51"), "halfTrunc").unwrap(), 3n);
});

test("fraction arithmetic stays reduced and reverses exactly", () => {
  for (let i = -11n; i <= 11n; i++) for (let j = 1n; j <= 13n; j++) {
    const a = R.make(i, j).unwrap(), b = R.make(j, i || 1n).unwrap();
    const sum = R.add(a, b);
    assert.ok(sum.denominator > 0n);
    assert.equal(I.gcd(sum.numerator, sum.denominator), 1n);
    assert.ok(R.equals(R.subtract(sum, b), a));
    assert.ok(R.equals(R.divide(R.multiply(a, b), b).unwrap(), a));
    assert.ok(R.equals(r(fraction(a)), a));
    const decimal = D.make(i, Number(j)).unwrap();
    assert.equal(D.toScaled(decimal, Number(j)).unwrap(), i);
    assert.ok(D.equals(d(text(decimal)), decimal));
  }
});

test("aggregation identities, exact averages and callback failures", () => {
  assert.equal(fraction(R.average([r("1"), r("0"), r("0")]).unwrap()), "1/3");
  assert.ok(D.average([d("1"), d("0"), d("0")]).isErr());
  assert.ok(D.average([]).isErr() && R.average([]).isErr());
  assert.equal(text(D.sum([])), "0");
  assert.equal(fraction(R.product([])), "1");
  const fail = () => { throw Error("bug"); };
  assert.throws(() => I.sumBy([1], fail), isPanic);
  assert.throws(() => D.sumBy([1], fail), isPanic);
  assert.throws(() => R.sumBy([1], fail), isPanic);
});

test("seeded binary64 and decimal round trips across both representations", () => {
  const bytes = new DataView(new ArrayBuffer(8));
  let state = 0x6d2b79f5;
  const next = () => state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  for (let i = 0; i < 256; i++) {
    bytes.setUint32(0, next());
    bytes.setUint32(4, next());
    const n = bytes.getFloat64(0);
    if (Number.isFinite(n)) {
      const decimal = D.fromNumber(n).unwrap();
      const ratio = R.fromNumber(n).unwrap();
      assert.equal(D.toNumber(decimal).unwrap(), n);
      assert.equal(R.toNumber(ratio).unwrap(), n);
      assert.ok(R.equals(R.fromBigDecimal(decimal), ratio));
    }
    const scale = next() % 61 - 30;
    const a = D.make(bytes.getBigInt64(0), scale).unwrap();
    const b = D.make(BigInt(next() || 1), next() % 61 - 30).unwrap();
    const product = D.multiply(a, b).unwrap();
    assert.ok(D.equals(D.divide(product, b).unwrap(), a));
    assert.ok(D.equals(D.subtract(D.add(a, b), b), a));
    assert.ok(D.equals(R.toBigDecimal(R.fromBigDecimal(a)).unwrap(), a));
  }
});
