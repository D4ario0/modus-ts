/**
 * Hash values within a process or define custom hashes for domain objects.
 * Equal values must share a hash, but a matching hash does not prove equality.
 *
 * @example
 * ```ts
 * import { Hash } from "modus.ts";
 *
 * Hash.hash({ id: 7 }) === Hash.hash({ id: 7 }); // true
 * ```
 * @module
 */
import { keys, structural } from "../internal/fields.ts";

/**
 * Protocol key for a custom numeric hash.
 *
 * @category protocols
 */
export const symbol: unique symbol = /* @__PURE__ */ Symbol.for("modus/Hash");

/**
 * Implement alongside value equality. Equal instances must produce equal hashes.
 *
 * @category types
 */
export interface Hash {
  /** Use the supplied callback for nested values so cycles are detected. */
  [symbol](visit?: typeof hash): number;
}

/**
 * Check for a custom hash method.
 *
 * @category inspection
 */
export function isHash(value: unknown): value is Hash {
  return typeof value === "object" && value !== null && symbol in value &&
    typeof value[symbol] === "function";
}

const identities = new WeakMap<object, number>();
let nextId = 0;

function mix(seed: number, value: number) {
  return Math.imul(seed ^ value, 16777619);
}

function text(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = mix(result, value.charCodeAt(i));
  return result | 0;
}

/**
 * Hash own enumerable fields in any insertion order, pairing each key with its value.
 *
 * @category hashing
 */
export function fields(value: object, visit = hash): number {
  let result = Array.isArray(value) ? mix(1, value.length) : 0;
  for (const key of keys(value)) {
    result = (result + mix(visit(key), visit(Reflect.get(value, key)))) | 0;
  }
  return result;
}

/**
 * Compute a process-local 32-bit hash for use in collections. Always confirm a
 * match with `Equal.equals`. Cyclic structures share a fallback hash.
 *
 * @example
 * ```ts
 * import { Hash } from "modus.ts";
 * Hash.hash({ a: 1, b: 2 }) === Hash.hash({ b: 2, a: 1 }); // true
 * ```
 *
 * @category hashing
 */
export function hash(value: unknown): number {
  const active = new WeakSet<object>();
  const computed = new WeakMap<object, number>();
  let cyclic = false;
  function visit(item: unknown): number {
    if (item === null || (typeof item !== "object" && typeof item !== "function")) {
      return text(typeof item + ":" + String(item));
    }
    const cached = computed.get(item);
    if (cached !== undefined) return cached;
    if (active.has(item)) {
      cyclic = true;
      return 0;
    }
    active.add(item);
    let result: number;
    if (isHash(item)) result = item[symbol](visit) | 0;
    else if (structural(item)) result = fields(item, visit);
    else {
      result = identities.get(item) ?? ++nextId;
      identities.set(item, result);
    }
    active.delete(item);
    computed.set(item, result);
    return result;
  }
  const result = visit(value);
  return cyclic ? 0 : result;
}
