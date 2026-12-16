import * as Equal from "../Equal/Equal.ts";
import * as Hash from "../Hash/Hash.ts";
import { defineFields, type Args } from "../internal/fields.ts";

/** Shared implementation of the equality and hashing protocols for data classes. */
export class Value implements Equal.Equal {
  constructor(props?: object) {
    defineFields(this, props);
  }

  /** Narrow an unknown value to an instance of the receiving class. */
  static is<T extends Value>(this: abstract new (...args: never[]) => T, value: unknown): value is T {
    return value instanceof this;
  }

  /** Compare instances with the same prototype by their own enumerable fields. */
  [Equal.symbol](other: unknown, compare = Equal.equals): boolean {
    return other instanceof Value && Object.getPrototypeOf(this) === Object.getPrototypeOf(other)
      && Equal.fields(this, other, compare);
  }

  /** Hash the same fields used for equality. */
  [Hash.symbol](visit = Hash.hash): number {
    return Hash.fields(this, visit);
  }
}

/**
 * Extend this class with a readonly payload. Fields are shallowly immutable.
 * Nested arrays and records retain their original references.
 *
 * @throws `TypeError` when constructing an instance with a reserved payload field.
 *
 * @example
 * ```ts
 * import { Data, Equal } from "modus.ts";
 * class User extends Data.Class<{ id: number }> {}
 * Equal.equals(new User({ id: 1 }), new User({ id: 1 })); // true
 * ```
 *
 * @category construction
 */
export const Class = Value as {
  new <P extends object = {}>(...args: Args<P>): Value & Readonly<P>;
  is: typeof Value.is;
};
