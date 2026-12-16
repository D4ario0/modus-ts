/**
 * Define a tuple constructor, read values by name or position and convert tuples to records.
 * Only indices are enumerable. Use `toRecord` for JSON objects instead of arrays.
 *
 * @example
 * ```ts
 * import { NamedTuple } from "@modus.ts/data-structures";
 *
 * const Invoice = NamedTuple.define("customer", "amount", "currency");
 * const invoice = Invoice.make("Dario", 120, "USD");
 * const [customer, amount] = invoice;
 * invoice.amount === amount; // true
 * NamedTuple.toRecord(invoice); // { customer: "Dario", amount: 120, currency: "USD" }
 * ```
 * @module
 */
import { Panic } from "modus.ts/Result";

const labels = /* @__PURE__ */ Symbol("NamedTuple.fields");

type Names = readonly string[];
type Positions<N extends Names> = { readonly [I in keyof N]: unknown };
type Fields<N extends Names, V extends Positions<N>> = {
  readonly [I in keyof N & `${number}` as string extends N[I] ? never : N[I] & string]: V[I];
};

/** A readonly tuple whose field names refer to the corresponding positions. */
export type NamedTuple<N extends Names, V extends Positions<N>> =
  Readonly<V> & Fields<N, V> & { readonly [labels]: N };

type Reserved = keyof unknown[] | keyof Object | "" | "__proto__" | "constructor" | "then" | "toJSON" | `${number}`;
type ValidNames<N extends Names, Seen extends string = never> =
  N extends readonly [infer Head extends string, ...infer Tail extends Names]
    ? Head extends Reserved | Seen ? never : ValidNames<Tail, Seen | Head>
    : unknown;

/**
 * Define field names once and infer the value types on each call to `make`.
 *
 * @param names - Unique, nonblank, nonnumeric names. Array properties, `then` and `toJSON` are reserved.
 *   The compiler rejects invalid literals, so a bad name or the wrong number of values to `make`
 *   only reaches runtime through a cast or a spread of `string[]`. That is a bug and raises a `Panic`.
 * @returns A constructor with frozen `fields`. Its `make` method shallowly freezes each tuple.
 * @category construction
 */
export function define<const N extends Names>(...names: N & ValidNames<N>) {
  const seen = new Set<string>();
  for (const name of names) {
    if (typeof name !== "string" || !name.trim() || !Number.isNaN(Number(name)) ||
        name in Array.prototype || name === "then" || name === "toJSON" || seen.has(name)) {
      throw new Panic("Invalid or duplicate named tuple field: " + String(name), new TypeError("Invalid field name"));
    }
    seen.add(name);
  }
  const fields: Readonly<N> = Object.freeze(names);

  /**
   * Build a tuple in field order. The compiler enforces the value count.
   */
  function make<const V extends Positions<N>>(...values: V): NamedTuple<Readonly<N>, V> {
    if (values.length !== fields.length) {
      throw new Panic("Expected " + fields.length + " values", new RangeError("Wrong value count"));
    }
    Object.defineProperty(values, labels, { value: fields });
    fields.forEach((name, i) => Object.defineProperty(values, name, { value: values[i] }));
    return Object.freeze(values) as NamedTuple<Readonly<N>, V>;
  }

  return Object.freeze({ fields, make });
}

/**
 * Get the field names in positional order.
 * @category inspection
 */
export const fields = <N extends Names>(tuple: { readonly [labels]: N }): N => tuple[labels];

/**
 * Copy the named fields to a plain object for interpolation or JSON object output.
 * @category conversion
 */
export function toRecord<N extends Names, V extends Positions<N>>(tuple: NamedTuple<N, V>): Fields<N, V> {
  return Object.fromEntries(fields(tuple).map((name, i) => [name, tuple[i]])) as unknown as Fields<N, V>;
}
