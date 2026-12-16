/**
 * Frozen tuples with named fields. Use the same value as an array or access
 * its positions by name. Only numeric indices are enumerable.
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
 * Define a reusable constructor. Each call to make infers the types of its values.
 * Fields must be unique, nonblank, nonnumeric and safe to use as array properties.
 * Invalid names throw TypeError. Passing the wrong number of values throws RangeError.
 * The tuple is shallowly frozen, so nested objects retain their original identity.
 */
export function define<const N extends Names>(...names: N & ValidNames<N>) {
  const seen = new Set<string>();
  for (const name of names) {
    if (typeof name !== "string" || !name.trim() || !Number.isNaN(Number(name)) ||
        name in Array.prototype || name === "then" || name === "toJSON" || seen.has(name)) {
      throw new TypeError("Invalid or duplicate named tuple field: " + String(name));
    }
    seen.add(name);
  }
  const fields: Readonly<N> = Object.freeze(names);

  function make<const V extends Positions<N>>(...values: V): NamedTuple<Readonly<N>, V> {
    if (values.length !== fields.length) throw new RangeError("Expected " + fields.length + " values");
    Object.defineProperty(values, labels, { value: fields });
    fields.forEach((name, i) => Object.defineProperty(values, name, { value: values[i] }));
    return Object.freeze(values) as NamedTuple<Readonly<N>, V>;
  }

  return Object.freeze({ fields, make });
}

/** Get the field names in positional order. */
export const fields = <N extends Names>(tuple: { readonly [labels]: N }): N => tuple[labels];

/** Copy the named fields to a plain object for interpolation or JSON object output. */
export function toRecord<N extends Names, V extends Positions<N>>(tuple: NamedTuple<N, V>): Fields<N, V> {
  return Object.fromEntries(fields(tuple).map((name, i) => [name, tuple[i]])) as unknown as Fields<N, V>;
}
