/**
 * Typed operations on fixed-length arrays, where each position has its own type, such as a CSV
 * row `[name, age, active]` or a `[key, value]` pair. Plain array methods widen
 * `[string, number]` to `(string | number)[]`. These functions keep the type of every position,
 * including the ones you don't touch.
 *
 * Build tuples with {@link make}, or with an `as const` literal. Nothing changes its input: every
 * function returns a new array. Positions are checked at compile time, so `Tuple.get(pair, 2)` on
 * a pair does not compile. Callbacks that throw become a `Panic`.
 *
 * | Task | Use |
 * |---|---|
 * | Check an array's length and narrow it to a tuple | {@link isTupleOf}, {@link isTupleOfAtLeast} |
 * | Read, reorder or drop positions | {@link get}, {@link pick}, {@link omit}, {@link renameIndices} |
 * | Add positions | {@link appendElement}, {@link appendElements} |
 * | Change values | {@link map}, {@link evolve}, {@link mapPick}, {@link mapOmit} |
 * | Compare, sort or sum tuples position by position | {@link makeEquivalence}, {@link makeOrder}, {@link makeCombiner}, {@link makeReducer} |
 *
 * @example
 * ```ts
 * import { Tuple } from "@modus.ts/data-structures";
 *
 * const row = Tuple.make("Ada", 36, true);         // [string, number, boolean]
 * Tuple.pick(row, [1, 0]);                         // [36, "Ada"]: [number, string]
 * Tuple.evolve(row, [name => name.toUpperCase()]); // ["ADA", 36, true]
 * ```
 * @module
 */
import { guard } from "./internal/guard.ts";
import { hasAtLeast } from "modus.ts/Arr";

type Values = readonly unknown[];
// Tuple positions are string keys, including on tuples intersected with named fields.
type NumericKey<K> = K extends `${infer I extends number}` ? I : never;
type Index<T extends Values> = NumericKey<keyof T>;
type Without<T extends Values, K, P extends unknown[] = []> =
  T extends readonly [infer H, ...infer R]
    ? [...(P["length"] extends K ? [] : [H]), ...Without<R, K, [...P, unknown]>]
    : [];
type Fixed<A, N extends number, P extends A[] = []> =
  number extends N ? readonly A[] :
  P["length"] extends N ? readonly [...P] :
  P["length"] extends 64 ? readonly A[] : Fixed<A, N, [...P, A]>;

/**
 * Create a tuple from the arguments, keeping each position's literal type without `as const`.
 * The result is a regular mutable array.
 *
 * @example
 * ```ts
 * const job = Tuple.make("resize", 640); // ["resize", 640]: type ["resize", 640]
 * ```
 * @category constructors
 */
export const make = <const T extends Values>(...v: [...T]): [...T] => v;

/**
 * Whether an array has exactly `n` elements. In an `if`, the array narrows to a read-only tuple
 * of that length, so positions up to `n - 1` are known to exist. Lengths above 64 narrow to a
 * plain read-only array.
 *
 * @example
 * ```ts
 * const parts = "12:30".split(":");
 * if (Tuple.isTupleOf(parts, 2)) {
 *   const [hours, minutes] = parts; // both are string, not string | undefined
 * }
 * ```
 * @category guards
 */
export const isTupleOf = <A, N extends number>(v: readonly A[], n: N): v is Fixed<A, N> =>
  hasAtLeast(v, n) && v.length === n;

/**
 * Whether an array has at least `n` elements, narrowing the first `n` positions to defined
 * values. The same function as `Arr.hasAtLeast`.
 *
 * @example
 * ```ts
 * const args = ["deploy", "--dry-run"];
 * if (Tuple.isTupleOfAtLeast(args, 1)) {
 *   const command = args[0]; // string
 * }
 * ```
 * @category guards
 */
export const isTupleOfAtLeast = hasAtLeast;

/**
 * Read one position. The index must exist in the tuple's type, so out-of-range reads don't compile.
 *
 * @example
 * ```ts
 * const entry = Tuple.make("theme", "dark");
 * Tuple.get(entry, 1); // "dark"
 * ```
 * @category access
 */
export const get = <const T extends Values, I extends Index<T>>(v: T, index: I): T[I] => v[index];

/**
 * Build a new tuple from the listed positions, in the order you list them. A position can appear
 * more than once.
 *
 * @example
 * ```ts
 * const row = Tuple.make("Ada", 36, "London");
 * Tuple.pick(row, [2, 0]); // ["London", "Ada"]
 * Tuple.pick(row, [0, 0]); // ["Ada", "Ada"]
 * ```
 * @category access
 */
export function pick<const T extends Values, const I extends readonly Index<T>[]>(v: T, indices: I) {
  return indices.map(i => v[i]) as { -readonly [K in keyof I]: T[I[K]] };
}

/**
 * Drop the listed positions. The remaining elements keep their relative order and their types.
 *
 * @example
 * ```ts
 * const row = Tuple.make("Ada", 36, true);
 * Tuple.omit(row, [1]); // ["Ada", true]: [string, boolean]
 * ```
 * @category access
 */
export function omit<const T extends Values, const I extends readonly Index<T>[]>(v: T, indices: I) {
  const drop = new Set<number>(indices);
  return v.filter((_, i) => !drop.has(i)) as number extends T["length"] | I["length"] ? T[number][] : Without<T, I[number]>;
}

/**
 * Add one element at the end, as a new position with its own type.
 *
 * @example
 * ```ts
 * Tuple.appendElement(Tuple.make("Ada", 36), true); // ["Ada", 36, true]
 * ```
 * @category building
 */
export const appendElement = <const T extends Values, const A>(v: T, item: A): [...T, A] => [...v, item];

/**
 * Concatenate two tuples, keeping every position's type.
 *
 * @example
 * ```ts
 * Tuple.appendElements(Tuple.make("Ada"), Tuple.make(36, true)); // ["Ada", 36, true]
 * ```
 * @category building
 */
export const appendElements = <const T extends Values, const U extends Values>(v: T, items: U): [...T, ...U] =>
  [...v, ...items];

type Evolver<T> = { readonly [K in keyof T]?: (item: T[K]) => unknown };
type Changed<A, F> = F extends (item: never) => infer B ? B : A;

/**
 * Transform positions with one callback each. Each callback receives that position's type, and
 * may return a different type. Use `undefined`, or a shorter array, to leave positions unchanged.
 *
 * @example
 * ```ts
 * const row = Tuple.make("ada", "36", true);
 * Tuple.evolve(row, [name => name.toUpperCase(), age => Number(age)]); // ["ADA", 36, true]
 * Tuple.evolve(row, [undefined, undefined, active => !active]);        // ["ada", "36", false]
 * ```
 * @category transforms
 */
export function evolve<const T extends Values, const F extends Evolver<T>>(v: T, callbacks: F) {
  return guard("Tuple.evolve", () => v.map((item, i) => {
    const fn = callbacks[i];
    return fn === undefined ? item : fn(item);
  })) as { [K in keyof T]: K extends keyof F ? Changed<T[K], F[K]> : T[K] };
}

/**
 * Fill positions with values copied from other positions of the same tuple. `mapping[i] = j`
 * puts the original element at `j` into position `i`. Unmapped positions keep their element. All
 * reads come from the original, so swaps work.
 *
 * @example
 * ```ts
 * const pair = Tuple.make("key", 42);
 * Tuple.renameIndices(pair, [1, 0]); // [42, "key"]
 * ```
 * @category transforms
 */
export function renameIndices<const T extends Values, const M extends {
  readonly [K in keyof T]?: Index<T> | `${Index<T>}`
}>(v: T, mapping: M) {
  return v.map((item, i) => mapping[i] === undefined ? item : v[Number(mapping[i])]) as {
    [K in keyof T]: K extends keyof M ? M[K] extends keyof T ? T[M[K]] : T[K] : T[K]
  };
}

/**
 * Transform every element with the same callback. The length stays the same, and every position
 * gets the callback's return type.
 *
 * @example
 * ```ts
 * Tuple.map(Tuple.make(1, "2", 3n), item => String(item)); // ["1", "2", "3"]: [string, string, string]
 * ```
 * @category transforms
 */
export function map<const T extends Values, B>(v: T, fn: (item: T[number]) => B) {
  return guard("Tuple.map", () => v.map(item => fn(item))) as { [K in keyof T]: B };
}

/**
 * Transform only the listed positions with one callback. The callback receives the union of
 * their types. Other positions keep their element and type.
 *
 * @example
 * ```ts
 * const line = Tuple.make(" Ada ", 36, " London ");
 * Tuple.mapPick(line, [0, 2], text => text.trim()); // ["Ada", 36, "London"]
 * ```
 * @category transforms
 */
export function mapPick<const T extends Values, const I extends readonly Index<T>[], B>(
  v: T, indices: I, fn: (item: T[I[number]]) => B,
) {
  const keep = new Set<number>(indices);
  return guard("Tuple.mapPick", () => v.map((item, i) => keep.has(i) ? fn(item as T[I[number]]) : item)) as {
    [K in keyof T]: K extends `${I[number]}` ? number extends I["length"] ? T[K] | B : B : T[K]
  };
}

/**
 * Transform every position except the listed ones with one callback. The callback receives the
 * union of the transformed positions' types.
 *
 * @example
 * ```ts
 * const row = Tuple.make("id-7", 2, 3);
 * Tuple.mapOmit(row, [0], n => n * 10); // ["id-7", 20, 30]
 * ```
 * @category transforms
 */
export function mapOmit<const T extends Values, const I extends readonly Index<T>[], B>(
  v: T, indices: I, fn: (item: T[number extends I["length"] ? number : Exclude<Index<T>, I[number]>]) => B,
) {
  type Item = T[number extends I["length"] ? number : Exclude<Index<T>, I[number]>];
  const skip = new Set<number>(indices);
  return guard("Tuple.mapOmit", () => v.map((item, i) => skip.has(i) ? item : fn(item as Item))) as {
    [K in keyof T]: K extends `${I[number]}` ? number extends I["length"] ? T[K] | B : T[K] : B
  };
}

type Binary<T extends Values, R> = { [K in keyof T]: (a: T[K], b: T[K]) => R };

/**
 * Build an equality check from one check per position. Two tuples are equal when every position
 * is; checking stops at the first mismatch.
 *
 * @example
 * ```ts
 * const sameUser = Tuple.makeEquivalence<[string, number]>([
 *   (a, b) => a.toLowerCase() === b.toLowerCase(),
 *   (a, b) => a === b,
 * ]);
 * sameUser(["Ada", 1], ["ada", 1]); // true
 * ```
 * @category comparison
 */
export function makeEquivalence<T extends Values>(checks: Binary<T, boolean>) {
  return (a: T, b: T) => guard("Tuple.makeEquivalence", () =>
    checks.every((check, i) => check(a[i], b[i])));
}

/**
 * Build a comparator for `Array.prototype.sort` from one comparator per position. The first
 * position that differs decides the order, like sorting by column A, then by column B.
 *
 * @example
 * ```ts
 * const byNameThenNewest = Tuple.makeOrder<[string, number]>([
 *   (a, b) => a.localeCompare(b),
 *   (a, b) => b - a,
 * ]);
 * const rows: [string, number][] = [["b", 1], ["a", 1], ["a", 2]];
 * rows.sort(byNameThenNewest); // [["a", 2], ["a", 1], ["b", 1]]
 * ```
 * @category comparison
 */
export function makeOrder<T extends Values>(orders: Binary<T, number>) {
  return (a: T, b: T) => guard("Tuple.makeOrder", () => {
    for (const [i, compare] of orders.entries()) {
      const result = compare(a[i], b[i]);
      if (result !== 0) return result;
    }
    return 0;
  });
}

type Combiners<T extends Values> = {
  readonly [K in keyof T]: { combine: (a: T[K], b: T[K]) => T[K] }
};

/**
 * Build a `combine(a, b)` that merges two tuples position by position, using one combiner per
 * position. Use {@link makeReducer} when you also need a starting value.
 *
 * @example
 * ```ts
 * const totals = Tuple.makeCombiner<[number, number]>([
 *   { combine: (a, b) => a + b },
 *   { combine: (a, b) => Math.max(a, b) },
 * ]);
 * totals.combine([2, 7], [3, 5]); // [5, 7]
 * ```
 * @category aggregation
 */
export function makeCombiner<T extends Values>(parts: Combiners<T>) {
  const combine = (a: T, b: T) => guard("Tuple.makeCombiner", () =>
    parts.map((part, i) => part.combine(a[i], b[i])) as unknown as T);
  return { combine };
}

/**
 * Like {@link makeCombiner}, plus an `initialValue` built from each position's starting value. Pass
 * both to `Array.prototype.reduce` to aggregate several columns in one pass.
 *
 * @example
 * ```ts
 * const stats = Tuple.makeReducer<[number, string]>([
 *   { combine: (a, b) => a + b, initialValue: 0 },
 *   { combine: (a, b) => a + b, initialValue: "" },
 * ]);
 * const rows: [number, string][] = [[1, "a"], [2, "b"]];
 * rows.reduce(stats.combine, stats.initialValue); // [3, "ab"]
 * ```
 * @category aggregation
 */
export function makeReducer<T extends Values>(parts: {
  readonly [K in keyof T]: Combiners<T>[K] & { initialValue: T[K] }
}) {
  return { ...makeCombiner<T>(parts), initialValue: parts.map(part => part.initialValue) as unknown as T };
}
