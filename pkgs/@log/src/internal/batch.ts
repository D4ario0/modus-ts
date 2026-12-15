import { Result } from "modus.ts/Result";
import type { BatchOptions } from "../Sink.ts";
import { guard, guardAsync } from "./guard.ts";

export function batch<Input, O, E>(format: (entry: Input) => O, options: BatchOptions<O, E>) {
  const window = options.window ?? 1000;
  if (!Number.isInteger(window) || window < 0 || window > 2147483647)
    throw new RangeError("Expected a non-negative 32-bit timer duration");
  let pending: O[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let chain: Promise<Result<void, E>> = Promise.resolve(Result.ok(undefined));

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending.length) return chain;
    const batch = pending;
    pending = [];
    chain = chain.then(async previous => {
      if (previous.isError()) return previous;
      const result = await guardAsync("Sink.batched flush", () => options.flush(batch));
      return result ?? Result.ok(undefined);
    });
    return chain;
  }

  const destination = (entry: Input) => guard("Sink.batched", () => {
    if (closed) throw new Error("Cannot write to a closed logger");
    pending.push(format(entry));
    if (timer === undefined) {
      // Keep the original rejected promise available to flush/close without an unhandled rejection.
      timer = setTimeout(() => { void flush().catch(() => {}); }, window);
    }
  });
  return Object.assign(destination, {
    flush,
    close() { closed = true; return flush(); },
  });
}
