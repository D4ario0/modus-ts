# Core consistency audit

## Resolution

The findings below describe the original behavior. The fixes are in core.
The [README](README.md) shows the updated signatures and migration examples.

- Use `mapAsync` for a guaranteed async chain. The original reproduction now
  fails type checking because the skipped branch can be synchronous.
- Unmapped exceptions in catching helpers are normalized to Error with the
  original cause. Explicit null and undefined mappings are preserved.
- Cache writes check the clock before modifying entries or pending loads.
  Local alarms retain delivery failures and ignore cancelled waits.
- Invalid configuration and unsafe lengths return Results. The array
  length predicate returns false. Callback defects retain the Panic boundary.
- Plain stream batching has the same chunkValues name in both modules.
  Async collection and remote release use AsyncResult. Schedule.retry keeps
  its policy-first argument order.
- Cron and Semaphore use erasable class fields. All 31 workspace package
  entries imported under Node 26.15.0.

## Original audit

### Highest priority

### 1. A failed Result can break an asynchronous chain

[Result.map](src/internal/result.ts#L1261) uses the callback's declared return
type for inference and its runtime function kind for a skipped callback. A
regular function returning a Promise is enough to expose the difference.
This example passed strict type checking. At runtime `typeof mapped.then`
was `"undefined"`.

```ts
import { Result, type AsyncResult } from "@modus.ts/core/Result";

function lookup(ok: boolean): Result<number, "missing"> {
  return ok ? Result.ok(1) : Result.error("missing");
}

const mapped: AsyncResult<number, "missing"> =
  lookup(false).map(n => Promise.resolve(n));
console.log(typeof mapped.then);
```

A skipped callback cannot reveal its return type at runtime. Keep it skipped.
Provide an explicit always-async operation or make the ambiguous overload
describe both possible outcomes. Check both branches of `recover`, `onSuccess`
and `onFailure` for the same reliance on function kind. Include a regular
Promise-returning function, an async function and a failed input in type and
runtime tests.

### 2. A failed cache write can erase a valid entry

[Cache.set](src/Cache/Cache.ts#L77) deletes an entry and detaches any pending
loader before reading the clock. I reproduced the following sequence. The
failed write raised a Panic, and the next read returned `undefined`.

```ts
import * as Cache from "@modus.ts/core/Cache";

let fail = false;
const cache = Cache.make<string, number>({
  capacity: 1,
  ttl: 10,
  clock() {
    if (fail) throw Error("clock unavailable");
    return 0;
  },
});
Cache.set(cache, "x", 1);
fail = true;
try { Cache.set(cache, "x", 2); } catch {}
fail = false;
console.log(Cache.get(cache, "x")); // Should still be 1
```

Read and validate the timestamp before mutation. Cover both an existing entry
and a pending loader. Also test a nonfinite clock reading, since comparing
expiry timestamps against NaN never expires the entry.

### 3. An alarm can disappear without a failure notification

[Alarm.make](src/Alarm/Alarm.ts#L44) clears the pending slot on a failed
clock wait. I injected a clock whose sleep returned a failed AsyncResult.
`set` returned success, the slot became empty and no error was reported
without an `onError` callback. A rejected wait takes a separate path that can
leave a stale slot. Handler exceptions default to a microtask throw.

Separate acceptance from delivery. Keep cancellation silent. Send other
failures to a single observable error path, including when no callback is
registered. Test that an old wait cannot clear its replacement. A delivery
failure needs its own reporting channel once `set` has already resolved.

### 4. Default caught errors can violate their TypeScript type

[Result.genCatching](src/internal/result.ts#L2137) and
[Service.genCatching](src/Service/Service.ts) default to Error. Throwing a
string in an async generator produced a string in the error branch. A caller
can therefore access `error.message` on a value that has no such property.
The nullish fallback also discards an explicit mapper result of null or
undefined. Test sync and async generators, mapped values and short-circuited
Results. Either normalize unmapped exceptions to Error with the original
cause or type them as unknown. Preserve expected Result errors unchanged.

## Recoverable input failures

These changes require a migration plan for callers that currently receive
plain values. Where tests intentionally expect RangeError, update the tests
and the examples along with the public contract.

| Surface | Current behavior | Recommended contract |
| --- | --- | --- |
| [Semaphore](src/Semaphore/Semaphore.ts#L32) | Invalid capacity and weight throw. Even acquire can throw before returning an AsyncResult. | Validate before allocating or contacting a backend. Return an invalid-capacity or invalid-weight error. Keep contention distinct from invalid input. |
| [Schedule](src/Schedule/Schedule.ts#L39) | Invalid policy options throw. A custom policy returning a negative delay rejects retry with RangeError. A failed clock wait returns the prior operation error. | Validate options when constructing the policy. Distinguish a bad delay, an explicit stop and a failed clock wait. |
| [Cache](src/Cache/Cache.ts#L39) | Negative capacity or invalid TTL throws in make. | Return a tagged configuration error before constructing state. Preserve valid zero capacity and zero TTL. |
| [Bytes.random](src/Bytes/Bytes.ts#L40) | Bad lengths throw. Allocation and unavailable host randomness can also throw. | Use a checked Result for validation and host failures. Never fall back to pseudo-random data. |
| [Arr.hasAtLeast](src/Arr/Arr.ts#L68) | Invalid minimum throws from a predicate. | Return false for invalid minima and retain type narrowing on valid inputs. |
| [Chunking](src/Stream/_chunk.ts) | A shared assertion throws in Arr.chunk, its chainable equivalent, Iter.chunk, Iter.chunkValues and AsyncIter.chunk. Generators delay validation until first pull. | Validate once before consuming input. Use a typed size error and define when lazy callers receive it. |
| [Str](src/Str/Str.ts#L563) | truncate throws for invalid max. Native repeat and padding can leak RangeError. | Use checked bounds and capture native length failures as [Num.zeroPad](src/Num/Num.ts#L682) already does. |

## Smaller inconsistencies

- [Ref](src/Ref/Ref.ts#L68) wraps update and listener failures in Panic. A
  custom equality function throwing Error escaped as raw Error in a probe.
  Apply the same callback guard to base and derived equality comparisons.
- [AsyncIter.collectResult](src/Stream/AsyncIter.ts#L355) and
  [Semaphore.release](src/Semaphore/Semaphore.ts#L193) for remote leases expose
  Promise of Result. Other public async operations offer AsyncResult chaining.
  Keep native promises acceptable at backend boundaries.
- [Iter.chunk](src/Stream/Iter.ts#L208) consumes Results while
  [AsyncIter.chunk](src/Stream/AsyncIter.ts#L231) consumes plain values.
  The sync plain-value operation is called chunkValues. Document this difference
  before deciding whether to add aliases.
- [Schedule.retry](src/Schedule/Schedule.ts#L127) takes the policy first.
  Several other utilities put the subject first. Keep the current order
  documented. A reorder alone offers little benefit for existing callers.

## Entry point check

On Node 26.15.0, native TypeScript import from the workspace succeeded for
28 of 31 package exports. The root, Cron and Semaphore failed with
ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX. Constructor parameter properties in
[Cron](src/Cron/Cron.ts#L27) and [Semaphore](src/Semaphore/Semaphore.ts#L49)
require transformation. Explicit field declarations and assignments would
address the workspace import failure. This test does not establish whether
an installed TypeScript package can run directly from node_modules or how
Workers bundling behaves.

Run from pkgs/core to repeat the entry point check.

```sh
node --input-type=module <<'JS'
import pkg from "./package.json" with { type: "json" };
for (const key of Object.keys(pkg.exports)) {
  try { await import(pkg.name + key.slice(1)); }
  catch (error) { console.log(key, error.code); process.exitCode = 1; }
}
JS
```

## Boundaries and verification

Explicit unwrap and assertion helpers deliberately throw. Callback defects,
unreachable cases and violations of reserved fields need a documented defect
policy. Internal exceptions already converted at the public boundary, such
as [DateTime.parseDuration](src/Temporal/DateTime.ts#L25), do not escape as
public validation failures.

The baseline passed `pnpm typecheck` and `vp test run` in pkgs/core with 452
tests across 26 files. Separate runtime and type probes supplied the
reproductions above. This pass did not exercise a deployed Worker or external
backend.
