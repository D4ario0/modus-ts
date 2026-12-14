# @modus.ts/extras

Specialized utilities that complement the [`modus.ts`](../modus) core. Each one is a separate
subpath import, so you only bundle what you use. The modules follow the same
[conventions](../modus/README.md#conventions) as the core: plain values for transformations,
`Result` for expected failures.

## Install

```sh
pnpm add modus.ts @modus.ts/extras
```

## Moving from Num and Str

If you already use Extras, replace `@modus.ts/extras/Allocation` with `@modus.ts/extras/Math` and use `Num.divideRoundHalfCeil` from `modus.ts` for rounded integer division.

The following helpers now live in separate modules. Keep the function names and change
the namespace in each call.

| Import from `@modus.ts/extras/` | Former core helpers |
|---|---|
| `Math` | `Num.largestRemainderShares` |
| `Checksum` | `Num.moduloComplement` |
| `FixedPoint` | `Num.parseFixed`, `Num.formatFixed` |
| `Case` | `Str.words`, `Str.noCase`, `NoCaseOptions`, `Str.slugify`, `Str.isSlug`, identifier case conversions and their aliases |

```ts
import * as IntegerMath from "@modus.ts/extras/Math";
import * as Checksum from "@modus.ts/extras/Checksum";
import * as FixedPoint from "@modus.ts/extras/FixedPoint";
import * as Case from "@modus.ts/extras/Case";

IntegerMath.largestRemainderShares([100, 100, 100], 3, 100).unwrap(); // [34, 33, 33]
FixedPoint.parseFixed("1.20", 2).unwrap(); // 120
FixedPoint.formatFixed(120, 2).unwrap(); // "1.20"
Checksum.moduloComplement(27, 10).unwrap(); // 3
Case.kebabCase("Año Nuevo"); // "año-nuevo"
Case.slugify("Año Nuevo"); // "ano-nuevo"
```

Numeric failures still use `Num.InvalidNumberError` and `Num.ParseError`.
Basic casing helpers such as `Str.capitalize` and `Str.toLowerCase` remain in core.

The `PriorityQueue`, `Graph` and `Trie` constructors return immutable, iterable
instances. Method calls and standalone functions share the same algorithms.
Iteration yields jobs in priority order, graph vertices in insertion order,
and trie entries in key order.

## PriorityQueue

The comparator determines which item comes out first. Equal priorities preserve
insertion order. For example, a larger number can mean a more urgent job.

```ts
import * as PriorityQueue from "@modus.ts/extras/PriorityQueue";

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
import * as Graph from "@modus.ts/extras/Graph";

const routes = Graph.make("A", "B", "C")
  .addEdge("A", "C", 9)
  .andThen(g => g.addEdge("A", "B", 2))
  .andThen(g => g.addEdge("B", "C", 3))
  .unwrap();

routes.bfs("A"); // ["A", "C", "B"]
routes.shortestPath("A", "C").unwrap(); // { path: ["A", "B", "C"], distance: 5 }
const reverse = routes.shortestPath("C", "A");
if (reverse.isErr()) console.log(reverse.error.code); // "Unreachable"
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
import * as Trie from "@modus.ts/extras/Trie";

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

## Math

Import the module as `IntegerMath` to keep JavaScript’s global `Math` available.

```ts
import * as IntegerMath from "@modus.ts/extras/Math";

IntegerMath.factorial(5).unwrap();        // 120
IntegerMath.binomial(52, 5).unwrap();     // 2598960
IntegerMath.extendedGcd(240, 46).unwrap(); // { gcd: 2, x: -9, y: 47 }
IntegerMath.modInverse(3, 11).unwrap();   // 4
IntegerMath.modPow(-2, 5, 7).unwrap();    // 3
IntegerMath.primeFactors(84).unwrap();    // [2, 2, 3, 7]
IntegerMath.isPrime(97);                  // true
```

Inputs and outputs are safe integers. Invalid operands, missing inverses and unsafe
results return `Err(Num.InvalidNumberError)`. The predicate `isPrime` returns `false`
for invalid numbers. Factorization uses trial division and can be slow for products
of two large primes.

## Base45

Base45 ([RFC 9285](https://www.rfc-editor.org/rfc/rfc9285)) encodes bytes using only characters of
the QR code alphanumeric set. A QR code stores those at 5.5 bits per character, against 8 for byte
mode, so the same data fits a smaller code. It is the encoding behind EU Digital COVID Certificates.

```ts
import * as Base45 from "@modus.ts/extras/Base45";

Base45.encode("Hello!!");             // "%69 VD92EX0"
Base45.decodeStr("%69 VD92EX0");      // Ok("Hello!!")
Base45.decode("QED8WEX0");            // Ok(Uint8Array) holding "ietf!"
```

| Function | Returns |
|---|---|
| `encode(v)` | `string`. `v` is text (encoded as UTF-8) or bytes. |
| `decode(v)` | `Result<Uint8Array, Base45.DecodeError>` |
| `decodeStr(v)` | `Result<string, Base45.DecodeError>`. Fails when the bytes are not valid UTF-8. |
| `alphabet` | The 45 characters, in digit order |

Things to know:

- **Output is uppercase and decoding is case-sensitive.** The RFC requires this. A lowercase string
  is rejected, not corrected.
- **Decoding is strict.** A length that leaves one character over, a character outside the
  alphabet, or a group whose value overflows its byte width is a `DecodeError`. Values are never
  truncated, so two different strings cannot decode to the same bytes.
- **`DecodeError.position`** points at the offending character or group when it is known.
- **The alphabet contains a space.** Do not trim an encoded string before decoding it.

```ts
Base45.decode("GGW");
// Err(DecodeError): "Base45 value out of range at position 0: 65536 > 0xffff"
```
