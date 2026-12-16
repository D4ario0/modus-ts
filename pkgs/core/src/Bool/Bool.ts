/**
 * Boolean logic as functions, so it composes with `map`, `filter` and `reduce`.
 *
 * - **Operators:** `not`, `and`, `or`, `xor`, `eqv`, `nand`, `nor`, `implies`. Each binary operator
 *   takes both operands, or just the right one and returns a function waiting for the left.
 * - **Branching:** {@link match} picks one of two lazily evaluated branches.
 * - **Whole collections:** {@link every} and {@link some} test an iterable of booleans.
 * - **Ordering and reducing:** `Order` (`false` before `true`), `Equivalence`, and the reducers
 *   `ReducerAnd` and `ReducerOr`.
 *
 * @example
 * ```ts
 * import { Bool } from "modus.ts";
 *
 * Bool.and(true, false);                       // false
 * [false, true].map(Bool.implies(false));      // [true, false]: each value implies false only when it is false
 * Bool.match(true, { onTrue: () => "yes", onFalse: () => "no" }); // "yes"
 * Bool.every([true, true, false]);             // false
 * ```
 * @module
 */
import { guard } from "../internal/guard.ts";

/**
 * Convert a value using the native Boolean constructor.
 *
 * @param value - Any JavaScript value.
 * @returns The truthiness of the value when called without `new`.
 * @example
 * ```ts
 * Bool.Boolean(0); // false
 * Bool.Boolean("false"); // true
 * ```
 * @category conversions
 */
export const Boolean = /* @__PURE__ */ (() => globalThis.Boolean)();

/**
 * Check for a primitive boolean without coercion.
 *
 * @param v - Value to test.
 * @returns Whether `v` narrows to `boolean`.
 * @example
 * ```ts
 * Bool.isBoolean(false); // true
 * Bool.isBoolean(new Boolean(true)); // false
 * ```
 * @category predicates
 */
export const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

/**
 * Negate a boolean.
 *
 * @param v - Boolean to invert.
 * @returns The opposite truth value.
 * @example
 * ```ts
 * [true, false].map(Bool.not); // [false, true]
 * ```
 * @category logic
 */
export const not = (v: boolean): boolean => !v;

function binary(op: (left: boolean, right: boolean) => boolean) {
  function apply(right: boolean): (left: boolean) => boolean;
  function apply(left: boolean, right: boolean): boolean;
  function apply(a: boolean, b?: boolean) {
    return b === undefined ? (left: boolean) => op(left, a) : op(a, b);
  }
  return apply;
}

/**
 * Both operands must be true.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.and(true, false); // false
 * Bool.and(false)(true); // false
 * ```
 * @category logic
 */
export const and = /* @__PURE__ */ binary((a, b) => a && b);
/**
 * At least one operand must be true.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.or(true, false); // true
 * Bool.or(false)(true); // true
 * ```
 * @category logic
 */
export const or = /* @__PURE__ */ binary((a, b) => a || b);
/**
 * Exactly one operand must be true.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.xor(true, false); // true
 * Bool.xor(false)(true); // true
 * ```
 * @category logic
 */
export const xor = /* @__PURE__ */ binary((a, b) => a !== b);
/**
 * Both operands must have the same truth value.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.eqv(true, false); // false
 * Bool.eqv(false)(true); // false
 * ```
 * @category logic
 */
export const eqv = /* @__PURE__ */ binary((a, b) => a === b);
/**
 * Negate {@link and}. Only two true operands give false.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.nand(true, false); // true
 * Bool.nand(false)(true); // true
 * ```
 * @category logic
 */
export const nand = /* @__PURE__ */ binary((a, b) => !(a && b));
/**
 * Negate {@link or}. Only two false operands give true.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.nor(true, false); // false
 * Bool.nor(false)(true); // false
 * ```
 * @category logic
 */
export const nor = /* @__PURE__ */ binary((a, b) => !(a || b));
/**
 * Test whether the left premise implies the right conclusion. Only true implying false fails.
 *
 * @param left - First operand in the two-argument form.
 * @param right - Second operand, supplied first when currying.
 * @returns The result, or a function accepting the left operand when given only the right operand.
 * @example
 * ```ts
 * Bool.implies(true, false); // false
 * Bool.implies(false)(true); // false
 * ```
 * @category logic
 */
export const implies = /* @__PURE__ */ binary((a, b) => !a || b);

/**
 * Compare two booleans for equality.
 *
 * @param a - First value.
 * @param b - Second value.
 * @returns True if both values are equal.
 * @example
 * ```ts
 * Bool.Equivalence(false, false); // true
 * ```
 * @category comparison
 */
export const Equivalence = (a: boolean, b: boolean): boolean => a === b;
/**
 * Compare booleans with false ordered before true.
 *
 * @param a - First value.
 * @param b - Second value.
 * @returns `-1` if a comes first, `0` for equal values, or `1` if b comes first.
 * @example
 * ```ts
 * [true, false].sort(Bool.Order); // [false, true]
 * ```
 * @category comparison
 */
export const Order = (a: boolean, b: boolean): -1 | 0 | 1 => a === b ? 0 : a ? 1 : -1;

type Branches<A, B> = { readonly onFalse: () => A; readonly onTrue: () => B };

/**
 * Build a function that evaluates only the selected branch.
 *
 * @param branches - Lazy callbacks for false and true.
 * @returns A function that selects a callback when passed a boolean.
 * @throws A `Panic` if the selected callback throws.
 * @example
 * ```ts
 * const label = Bool.match({ onFalse: () => "off", onTrue: () => "on" });
 * label(true); // "on"
 * ```
 * @category matching
 */
export function match<A, B>(branches: Branches<A, B>): (value: boolean) => A | B;
/**
 * Evaluate only the branch selected by the boolean.
 *
 * @param value - Boolean used to select the callback.
 * @param branches - Lazy callbacks for false and true.
 * @returns The result of `onTrue()` for true or `onFalse()` for false.
 * @throws A `Panic` if the selected callback throws.
 * @example
 * ```ts
 * Bool.match(false, { onFalse: () => "off", onTrue: () => "on" }); // "off"
 * ```
 * @category matching
 */
export function match<A, B>(value: boolean, branches: Branches<A, B>): A | B;
export function match<A, B>(value: boolean | Branches<A, B>, branches?: Branches<A, B>) {
  if (!isBoolean(value)) return (v: boolean) => match(v, value);
  return guard<A | B>("Bool.match", value ? branches!.onTrue : branches!.onFalse);
}

/**
 * Stop reading at the first false value.
 *
 * @param values - Any iterable of booleans.
 * @returns `false` if found, otherwise `true`, including for empty input.
 * @example
 * ```ts
 * Bool.every([true, false]); // false
 * Bool.every([]); // true
 * ```
 * @category collections
 */
export function every(values: Iterable<boolean>): boolean {
  return Iterator.from(values).every(Boolean);
}

/**
 * Stop reading at the first true value.
 *
 * @param values - Any iterable of booleans.
 * @returns `true` if found, otherwise `false`, including for empty input.
 * @example
 * ```ts
 * Bool.some([true, false]); // true
 * Bool.some([]); // false
 * ```
 * @category collections
 */
export function some(values: Iterable<boolean>): boolean {
  return Iterator.from(values).some(Boolean);
}

function reducer(initialValue: boolean, combine: (a: boolean, b: boolean) => boolean) {
  return {
    initialValue,
    combine,
    combineAll(values: Iterable<boolean>) {
      return Iterator.from(values).reduce(combine, initialValue);
    },
  } as const;
}

/**
 * Fold all values with AND. Use {@link every} to stop early.
 *
 * @example
 * ```ts
 * Bool.ReducerAnd.combineAll([true, false]); // false
 * Bool.ReducerAnd.combineAll([]); // true
 * ```
 * @category reducers
 */
export const ReducerAnd = /* @__PURE__ */ reducer(true, and);
/**
 * Fold all values with OR. Use {@link some} to stop early.
 *
 * @example
 * ```ts
 * Bool.ReducerOr.combineAll([true, false]); // true
 * Bool.ReducerOr.combineAll([]); // false
 * ```
 * @category reducers
 */
export const ReducerOr = /* @__PURE__ */ reducer(false, or);
