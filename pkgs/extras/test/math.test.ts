import assert from "node:assert/strict";
import { test } from "node:test";
import { Num } from "modus.ts";
import * as M from "@modus.ts/extras/Math";

const max = Number.MAX_SAFE_INTEGER;

test("combinatorics preserves exact safe counts and stops on overflow", () => {
  assert.equal(M.factorial(0).unwrap(), 1);
  assert.equal(M.factorial(18).unwrap(), 6402373705728000);
  assert.ok(M.factorial(19).isErr());
  assert.ok(M.factorial(max).isErr());
  assert.equal(M.binomial(0, 0).unwrap(), 1);
  assert.equal(M.binomial(52, 5).unwrap(), 2598960);
  assert.equal(M.binomial(56, 28).unwrap(), 7648690600760440);
  assert.equal(M.binomial(max, max - 1).unwrap(), max);
  assert.ok(M.binomial(57, 28).isErr());
  assert.ok(M.binomial(max, 2 ** 51).isErr());
  assert.ok(M.binomial(3, 4).isErr());
  assert.ok(M.binomial(3, -1).isErr());
  assert.ok(M.factorial(-1).isErr());
});

test("Bézout identity and modular inverses hold with signs and safe integer extremes", () => {
  for (const a of [-max, -240, -13, -1, 0, 1, 37, max - 1, max]) {
    for (const b of [-max, -46, 0, 1, 2, 11, 46, max - 2, max]) {
      const { gcd, x, y } = M.extendedGcd(a, b).unwrap();
      assert.equal(gcd, Num.gcd(a, b).unwrap());
      assert.equal(BigInt(a) * BigInt(x) + BigInt(b) * BigInt(y), BigInt(gcd));
      const inverse = M.modInverse(a, b);
      if (b <= 1 || gcd !== 1) assert.ok(inverse.isErr());
      else {
        const i = inverse.unwrap();
        assert.ok(i >= 0 && i < b);
        assert.equal((BigInt(a) * BigInt(i) - 1n) % BigInt(b), 0n);
      }
    }
  }
});

test("modular powers avoid unsafe products and handle exponent zero", () => {
  assert.equal(M.modPow(0, 0, 1).unwrap(), 0);
  assert.equal(M.modPow(0, 0, 7).unwrap(), 1);
  assert.equal(M.modPow(-2, 5, 7).unwrap(), 3);
  assert.equal(M.modPow(max - 1, max, max).unwrap(), max - 1);
  assert.equal(M.modPow(max - 123, 37, max).unwrap(), Number(BigInt(max - 123) ** 37n % BigInt(max)));
  assert.ok(M.modPow(2, -1, 3).isErr());
  assert.ok(M.modPow(2, 3, 0).isErr());
});

test("primality agrees with trial division and rejects strong pseudoprimes", () => {
  for (let n = 0; n <= 5000; n++) {
    let prime = n >= 2;
    for (let i = 2; i * i <= n && prime; i++) prime = n % i !== 0;
    assert.equal(M.isPrime(n), prime, String(n));
  }
  assert.ok(M.isPrime(2 ** 31 - 1));
  assert.ok(!M.isPrime(341550071728321));
  assert.ok(!M.isPrime(max));
});

test("factors are ordered, preserve multiplicity and reconstruct the input", () => {
  assert.deepEqual(M.primeFactors(1).unwrap(), []);
  assert.deepEqual(M.primeFactors(84).unwrap(), [2, 2, 3, 7]);
  assert.deepEqual(M.primeFactors(max).unwrap(), [6361, 69431, 20394401]);
  for (let n = 2; n <= 2000; n++) {
    const factors = M.primeFactors(n).unwrap();
    assert.ok(factors.every((p, i) => M.isPrime(p) && (!i || p >= factors[i - 1])));
    assert.equal(factors.reduce((a, b) => a * b, 1), n);
  }
  assert.ok(M.primeFactors(0).isErr());
  assert.ok(M.primeFactors(-5).isErr());
});

test("invalid operands produce typed errors or false", () => {
  for (const v of [1.5, NaN, Infinity, max + 1]) {
    assert.equal(M.isPrime(v), false);
    for (const result of [
      M.factorial(v), M.binomial(v, 1), M.binomial(4, v), M.primeFactors(v),
      M.extendedGcd(v, 1), M.extendedGcd(1, v), M.modInverse(v, 3), M.modInverse(1, v),
      M.modPow(v, 1, 3), M.modPow(2, v, 3), M.modPow(2, 1, v),
    ]) assert.ok(result.isErr() && result.error instanceof Num.InvalidNumberError);
  }
});
