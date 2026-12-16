# @modus.ts/data-structures

Install with `pnpm add modus.ts @modus.ts/data-structures`. This package targets `modus.ts` 1.0.0 and uses the
public core APIs for equality, callbacks and Results. Core works without this package.

| Module | Use it for |
| --- | --- |
| Map | Immutable key-value updates and merges |
| Set | Membership, unions and differences |
| Tuple | Position-specific types for fixed-length arrays |
| NamedTuple | Frozen tuples with runtime field names and positional access |
| Queue | Asynchronous FIFO delivery with backpressure |
| PriorityQueue | Stable ordering with a comparator |
| Graph | Traversals, shortest paths and dependency ordering |
| Trie | Prefix search and longest matching routes |

Import namespaces from the package root or use a subpath such as
`import * as Graph from "@modus.ts/data-structures/Graph"`.

## Maps and sets

```ts
import { Map, Set } from "@modus.ts/data-structures";

const prices = Map.make(["apple", 10], ["pear", 5]);
const adjusted = prices.set("banana", 20)
  .map(price => price * 2)
  .filter(price => price > 15)
  .toRecord();
// { apple: 20, banana: 40 }
prices.size; // 2

const permissions = Set.make("read", "write")
  .add("admin")
  .difference(Set.make("write"));
permissions.toArray(); // ["read", "admin"]
```

Updates preserve the original collection. Use `Map.from(entries)` and
`Set.from(values)` to snapshot iterables, including fluent arrays from core.
Use `.toMap()` and `.toSet()` for mutable native copies. Alias the imports as
`Map as Maps` and `Set as Sets` when using native constructors alongside them.

Maps and sets use native key and member equality. Object identity matters and
`NaN` matches itself. `Map.getOrElse` only calls the fallback for a missing key,
even when a stored value is `undefined`. For shared keys, `Map.union` keeps the
right value, `Map.intersection` keeps the left value, and `Map.mergeWith` lets
you combine both. Both modules' `filterMap` helpers keep successful Results.

## Tuples

```ts
import { Tuple } from "@modus.ts/data-structures";

const job = Tuple.make("resize", 640);
const dimensions = Tuple.pick(job, [1, 0]); // [640, "resize"]
```

## Named tuples

Define field order once. Each call to `make` infers the value types from its arguments.

```ts
import { NamedTuple } from "@modus.ts/data-structures";

const Invoice = NamedTuple.define("customer", "amount", "currency");
const invoice = Invoice.make("Dario", 120, "USD");

invoice.customer;              // "Dario"
invoice[1];                    // 120
const [customer, amount] = invoice;
NamedTuple.fields(invoice);    // ["customer", "amount", "currency"]
NamedTuple.toRecord(invoice);  // { customer: "Dario", amount: 120, currency: "USD" }
```

Tuples are shallowly frozen arrays. Iteration, array spread and JSON serialization
use positions. Use `NamedTuple.toRecord(invoice)` for named interpolation or object
serialization. Nested values keep their original references.

Field names must be unique and cannot be blank, numeric, inherited array properties,
`length`, `then` or `toJSON`. Invalid names throw `TypeError`. A mismatched number of
values throws `RangeError`.

## Queue

Use this shared FIFO queue for asynchronous producers and consumers. Use
`PriorityQueue` for immutable snapshots ordered by a comparator.

```ts
import { Queue } from "@modus.ts/data-structures";

const job: [string, number] = ["resize", 640];
const jobs = Queue.bounded<[string, number]>(2).getOrThrow(); // InvalidCapacity for -1 or 1.5
await Queue.offer(jobs, job);
Queue.end(jobs);
const batch = await Queue.collect(jobs); // Ok([["resize", 640]])
```

A bounded queue waits for space, so run a consumer concurrently when producing more
than the buffer can hold. Capacity zero pairs each producer with a reader.
`Queue.dropping` rejects overflow and `Queue.sliding` evicts the oldest item. `bounded`, `dropping` and `sliding` return a `Result` because the capacity is checked; `unbounded()` is a plain queue.

`Queue.take` waits for one item and returns a promised Result. `Queue.takeUnsafe`
returns a Result immediately or `undefined` if it would block. After the buffer and
pending offers drain, readers receive `Queue.Done` for normal completion or the
error supplied to `Queue.fail`. `Queue.collect` treats normal completion as success.
`Queue.shutdown` discards buffered items and releases waiting operations immediately.

## PriorityQueue

The comparator determines which item comes out first. Equal priorities preserve
insertion order. For example, a larger number can mean a more urgent job.

```ts
import * as PriorityQueue from "@modus.ts/data-structures/PriorityQueue";

const jobs = PriorityQueue.from(
  [{ name: "archive", priority: 1 }, { name: "build", priority: 2 }],
  (a, b) => b.priority - a.priority,
);
const pending = jobs.insert({ name: "test", priority: 2 });
const [first, remaining] = pending.pop()!;
first.name; // "build"
remaining.toArray().map(job => job.name); // ["test", "archive"]
pending.size; // 3
```

`peek()` reads the next item in constant time. Both `peek()` and `pop()` return
`undefined` on an empty queue. Keep the new queue after each insert or pop.
Both operations take O(log n) time.

## Graph

Edges are directed by default. Use `Graph.empty<string>(false)` for two-way
routes. `addEdge` creates missing vertices and returns a `Result`. Weights
default to 1 and must be finite and nonnegative.

```ts
import * as Graph from "@modus.ts/data-structures/Graph";

const routes = Graph.make("A", "B", "C")
  .addEdge("A", "C", 9)
  .flatMap(g => g.addEdge("A", "B", 2))
  .flatMap(g => g.addEdge("B", "C", 3))
  .getOrThrow();

routes.bfs("A"); // ["A", "C", "B"]
routes.shortestPath("A", "C").getOrThrow(); // { path: ["A", "B", "C"], distance: 5 }
const reverse = routes.shortestPath("C", "A");
if (!reverse.ok) console.log(reverse.error.code); // "Unreachable"
```

`bfs` visits vertices by hop count and `dfs` follows one branch at a time.
Both ignore weights. Use `shortestPath` to minimize total weight.

For dependencies, point each edge from the prerequisite to the dependent task.
`topologicalSort` returns a valid order or a `GraphError` with code `"Cycle"`
or `"Undirected"`.

## Trie

Use a trie for exact string lookups, autocomplete, or longest-prefix routing.
Updates return a new trie and share unchanged branches with the previous version.

```ts
import * as Trie from "@modus.ts/data-structures/Trie";

const routes = Trie.make(["/", "home"], ["/users/", "users"]);
const extended = routes.insert("/users/settings", "settings");

extended.longestPrefixOf("/users/42"); // ["/users/", "users"]
Array.from(extended.keysWithPrefix("/users/")); // ["/users/", "/users/settings"]
routes.get("/users/settings"); // undefined
```

Iteration uses JavaScript string order. Keys are case-sensitive, and the empty
string matches every input as a fallback prefix. Use `has` to distinguish a
missing key from a stored `undefined`. `compact` removes undefined values and
`filterMap` keeps successful Results.

The API is adapted from Effect's Trie. See [NOTICE](./NOTICE).
