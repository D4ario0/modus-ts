import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { Bytes, Base64, Hex, Utf8 } from "../src/index.ts";

const u = (...n: number[]) => new Uint8Array(n);

describe("Bytes building", () => {
  test("concat: none, one, many; copies", () => {
    assert.deepEqual(Bytes.concat(), u());
    const a = u(1, 2);
    const c = Bytes.concat(a);
    assert.deepEqual(c, a);
    c[0] = 9;
    assert.equal(a[0], 1);
    assert.deepEqual(Bytes.concat(u(1), u(), u(2, 3)), u(1, 2, 3));
  });

  test("slice copies, view shares memory", () => {
    const a = u(1, 2, 3, 4);
    const s = Bytes.slice(a, 1, 3);
    s[0] = 99;
    assert.deepEqual(a, u(1, 2, 3, 4));
    assert.deepEqual(s, u(99, 3));
    const w = Bytes.view(a, 1, 3);
    w[0] = 77;
    assert.equal(a[1], 77);
    assert.deepEqual(Bytes.slice(a, -2), u(3, 4));
  });

  test("random: any length, fills, non-constant", () => {
    assert.equal(Bytes.random(0).length, 0);
    assert.throws(() => Bytes.random(1.5), RangeError);
    const big = Bytes.random(200_000);
    assert.equal(big.length, 200_000);
    // every 65536 block must have been filled (an unfilled tail would be all zeros)
    for (const off of [0, 65536, 131072, 196608])
      assert.ok(big.subarray(off, off + 1000).some((b) => b !== 0), `block at ${off}`);
    assert.notDeepEqual(Bytes.random(16), Bytes.random(16));
    assert.throws(() => Bytes.random(-1), RangeError);
  });

  test("results are plain-ArrayBuffer Bytes, usable with WebCrypto", async () => {
    const key = Bytes.random(32);
    const data = Bytes.concat(Utf8.encode("x"), key);
    const digest = await crypto.subtle.digest("SHA-256", data);
    assert.equal(digest.byteLength, 32);
    const decoded = Base64.decode(Base64.encode(data)).unwrap();
    const hexed = Hex.decode(Hex.encode(data)).unwrap();
    assert.ok(Bytes.equals(decoded, hexed));
    await crypto.subtle.digest("SHA-256", decoded);
  });
});

describe("Bytes comparing", () => {
  test("equals", () => {
    assert.ok(Bytes.equals(u(), u()));
    assert.ok(Bytes.equals(u(1, 2), u(1, 2)));
    assert.ok(!Bytes.equals(u(1, 2), u(1, 3)));
    assert.ok(!Bytes.equals(u(1, 2), u(1)));
  });

  test("equalsConstantTime agrees with equals on every case", () => {
    const cases = [u(), u(0), u(1, 2, 3), u(1, 2, 4), u(255, 255), u(1, 2)];
    for (const a of cases) for (const b of cases)
      assert.equal(Bytes.equalsConstantTime(a, b), Bytes.equals(a, b));
    const x = Bytes.random(64);
    for (let i = 0; i < 64; i++) { // a difference at any position is detected
      const y = new Uint8Array(x);
      y[i] ^= 1;
      assert.equal(Bytes.equalsConstantTime(x, y), false);
    }
  });

  test("compare is lexicographic by unsigned value and sorts", () => {
    assert.equal(Bytes.compare(u(1, 2), u(1, 3)), -1);
    assert.equal(Bytes.compare(u(1, 3), u(1, 2)), 1);
    assert.equal(Bytes.compare(u(1, 2), u(1, 2)), 0);
    assert.equal(Bytes.compare(u(1), u(1, 0)), -1); // prefix sorts first
    assert.equal(Bytes.compare(u(), u(0)), -1);
    assert.equal(Bytes.compare(u(255), u(1)), 1); // unsigned, not signed
    const sorted = [u(2), u(1, 9), u(1), u(0, 255)].sort(Bytes.compare);
    assert.deepEqual(sorted, [u(0, 255), u(1), u(1, 9), u(2)]);
  });
});

describe("Bytes searching", () => {
  test("startsWith / endsWith", () => {
    assert.ok(Bytes.startsWith(u(1, 2, 3), u(1, 2)));
    assert.ok(Bytes.startsWith(u(1), u()));
    assert.ok(!Bytes.startsWith(u(1), u(1, 2)));
    assert.ok(!Bytes.startsWith(u(1, 2, 3), u(2)));
    assert.ok(Bytes.endsWith(u(1, 2, 3), u(2, 3)));
    assert.ok(Bytes.endsWith(u(1), u()));
    assert.ok(!Bytes.endsWith(u(3), u(2, 3)));
    assert.ok(!Bytes.endsWith(u(1, 2, 3), u(2)));
  });

  test("indexOf: overlaps, ends, from, empty, absent", () => {
    assert.equal(Bytes.indexOf(u(1, 2, 1, 2, 3), u(1, 2, 3)), 2);
    assert.equal(Bytes.indexOf(u(1, 1, 1, 2), u(1, 1, 2)), 1);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(3)), 2);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(2, 3)), 1);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(3, 4)), undefined);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(4)), undefined);
    assert.equal(Bytes.indexOf(u(), u(1)), undefined);
    assert.equal(Bytes.indexOf(u(1, 2, 1, 2), u(1, 2), 1), 2);
    assert.equal(Bytes.indexOf(u(1, 2, 1, 2), u(1, 2), -2), 2);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(), 1), 1);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(), 99), 3);
    assert.equal(Bytes.indexOf(u(1, 2, 3), u(1), 99), undefined);
  });

  test("indexOf agrees with a brute-force oracle on random data", () => {
    const naive = (h: Uint8Array, n: Uint8Array, from: number) => {
      for (let i = from; i + n.length <= h.length; i++) {
        let ok = true;
        for (let j = 0; j < n.length; j++) if (h[i + j] !== n[j]) { ok = false; break; }
        if (ok) return i;
      }
      return undefined;
    };
    for (let t = 0; t < 300; t++) {
      const h = u(...Array.from({ length: (t * 7) % 40 }, (_, i) => (i * 31 + t) % 3));
      const n = u(...Array.from({ length: 1 + (t % 4) }, (_, i) => (i + t) % 3));
      const from = t % 5;
      assert.equal(Bytes.indexOf(h, n, from), naive(h, n, Math.min(from, h.length)), `t=${t}`);
    }
  });
});
