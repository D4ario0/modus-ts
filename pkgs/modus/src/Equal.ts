/**
 * Compare data by value, including nested records and arrays with cycles. Use
 * `equals` for a direct comparison and `by` to compare values through a selected
 * property. Objects can define their own equality using `Equal.symbol`.
 *
 * @example
 * ```ts
 * import { Equal } from "modus-ts";
 * const saved = { email: true, topics: ["orders"] };
 * Equal.equals(saved, { topics: ["orders"], email: true }); // true
 * ```
 * @module
 */
import { ImmutableMap } from "./Map.ts";
import { ImmutableArray } from "./array/index.ts";
import * as Sets from "./Set.ts";
import { equals as bytesEqual } from "./Bytes.ts";
import * as Duration from "./datetime/Duration.ts";
import { guard } from "./internal/guard.ts";
import { Temporal } from "./internal/temporal.ts";
import * as Decimal from "./num/BigDecimal.ts";
import * as Rational from "./num/Rational.ts";
import { isPlainObject } from "./obj/index.ts";

/** Opt in to value equality on a class prototype. */
export const symbol: unique symbol = Symbol("modus/Equal");

/** Implementations must be reflexive, symmetric and transitive. */
export interface Equal {
  [symbol](other: unknown): boolean;
}

/** Check for a custom comparison method. */
export const isEqual = (v: unknown): v is Equal =>
  typeof v === "object" && v !== null && symbol in v && typeof v[symbol] === "function";

const same = (a: unknown, b: unknown) => a === b || (a !== a && b !== b);
const enumerable = (v: object, key: PropertyKey) => Object.prototype.propertyIsEnumerable.call(v, key);
const keys = (v: object) => Reflect.ownKeys(v).filter(key => enumerable(v, key));

type Pair = [unknown, unknown];

function valueEquals(x: object, y: object): boolean {
  if (x instanceof Date && y instanceof Date) return same(x.getTime(), y.getTime());
  if (x instanceof RegExp && y instanceof RegExp) return x.source === y.source && x.flags === y.flags;
  if (x instanceof Uint8Array && y instanceof Uint8Array) return bytesEqual(x, y);
  if (Duration.isDuration(x) && Duration.isDuration(y)) return Duration.equals(x, y);
  if (x instanceof Temporal.PlainDate && y instanceof Temporal.PlainDate) return x.equals(y);
  if (x instanceof Temporal.PlainTime && y instanceof Temporal.PlainTime) return x.equals(y);
  if (x instanceof Temporal.PlainDateTime && y instanceof Temporal.PlainDateTime) return x.equals(y);
  if (x instanceof Temporal.Instant && y instanceof Temporal.Instant) return x.equals(y);
  if (x instanceof Temporal.ZonedDateTime && y instanceof Temporal.ZonedDateTime) return x.equals(y);
  return false;
}

function compare(a: unknown, b: unknown): boolean {
  const pending: Pair[] = [[a, b]];
  // Track pairs, since one shared subobject can appear opposite several independent copies.
  const seen = new WeakMap<object, WeakSet<object>>();
  while (pending.length) {
    const [x, y] = pending.pop()!;
    if (same(x, y)) continue;
    if (typeof x !== "object" || !x || typeof y !== "object" || !y) return false;

    if (Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return false;
    if (isEqual(x)) {
      if (!isEqual(y) || !x[symbol](y)) return false;
      continue;
    }
    if (isEqual(y)) return false;
    if (Decimal.isBigDecimal(x)) {
      if (!Decimal.isBigDecimal(y) || !Decimal.equals(x, y)) return false;
      continue;
    }
    if (Decimal.isBigDecimal(y)) return false;
    if (Rational.isRational(x)) {
      if (!Rational.isRational(y) || !Rational.equals(x, y)) return false;
      continue;
    }
    if (Rational.isRational(y)) return false;

    const matches = seen.get(x);
    if (matches?.has(y)) continue;
    if (matches) matches.add(y);
    else seen.set(x, new WeakSet([y]));

    if (Array.isArray(x) || isPlainObject(x)) {
      if (Array.isArray(x) && (!Array.isArray(y) || x.length !== y.length)) return false;
      const names = keys(x);
      if (names.length !== keys(y).length) return false;
      for (const key of names) {
        if (!enumerable(y, key)) return false;
        pending.push([Reflect.get(x, key), Reflect.get(y, key)]);
      }
    } else if (x instanceof ImmutableArray && y instanceof ImmutableArray) {
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i++) pending.push([x.at(i), y.at(i)]);
    } else if ((x instanceof Map && y instanceof Map) || (x instanceof ImmutableMap && y instanceof ImmutableMap)) {
      if (x.size !== y.size) return false;
      for (const [key, value] of x) {
        if (!y.has(key)) return false;
        pending.push([value, y.get(key)]);
      }
    } else if ((x instanceof Set && y instanceof Set) || (x instanceof Sets.ImmutableSet && y instanceof Sets.ImmutableSet)) {
      if (!Sets.equals(x, y)) return false;
    } else if (!valueEquals(x, y)) return false;
  }
  return true;
}

/**
 * Compare own enumerable string and symbol keys, ignoring record key order.
 * Arrays preserve order and holes. NaN equals NaN, and signed zeros compare equal.
 * Map keys and Set members use native membership. Unknown classes use identity.
 * @category comparison
 */
export const equals = (a: unknown, b: unknown): boolean =>
  same(a, b) || guard("Equal.equals", () => compare(a, b));

/** Build a reusable comparison on a selected field or composite key. */
export const by = <T>(select: (value: T) => unknown) => (a: T, b: T): boolean =>
  guard("Equal.by", () => equals(select(a), select(b)));
