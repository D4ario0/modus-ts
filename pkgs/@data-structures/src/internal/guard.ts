import { isPanic, Panic } from "modus.ts/Result";

/** Preserve the original cause and avoid wrapping a Panic twice. */
export function guard<T>(name: string, fn: () => T): T {
  try {
    return fn();
  } catch (cause) {
    if (isPanic(cause)) throw cause;
    throw new Panic(name + " threw", cause);
  }
}
