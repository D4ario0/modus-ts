/**
 * Choose a collection for keyed data, fixed positions, queued work or connected values.
 *
 * - {@link Map} looks up, transforms and combines key-value pairs without mutation.
 * - {@link Set} tests membership and computes set operations without mutation.
 * - {@link Tuple} preserves position types when rearranging or transforming a tuple.
 * - {@link NamedTuple} gives tuple positions names and converts tuples to records.
 * - {@link Queue} coordinates asynchronous producers and consumers in FIFO order.
 * - {@link PriorityQueue} removes items by priority and preserves insertion order for ties.
 * - {@link Graph} connects vertices, traverses neighbors and finds paths.
 * - {@link Trie} looks up string keys and matches prefixes.
 *
 * @example
 * ```ts
 * import { Set } from "@modus.ts/data-structures";
 *
 * const tags = Set.make("draft");
 * tags.add("review").toArray(); // ["draft", "review"]
 * tags.has("review"); // false
 * ```
 * @module
 */
export * as Map from "./Map.ts";
export * as Set from "./Set.ts";
export * as Tuple from "./Tuple.ts";
export * as NamedTuple from "./NamedTuple.ts";
export * as Queue from "./Queue.ts";
export * as PriorityQueue from "./PriorityQueue.ts";
export * as Graph from "./Graph.ts";
export * as Trie from "./Trie.ts";
