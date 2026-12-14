import { Result } from "./result.ts";

// This entry point prefers globalThis.Temporal and supplies all calendars on fallback.
// It never installs a global, so native and fallback consumers use the same import.
export { Temporal } from "temporal-polyfill/full";

export function attempt<E>(ErrorType: new (fields: { cause: unknown; message: string }) => E) {
  return <T>(operation: () => T): Result<T, E> => {
    try {
      return Result.ok(operation());
    } catch (cause) {
      return Result.err(new ErrorType({
        cause,
        message: cause instanceof Error ? cause.message : "Temporal operation failed",
      }));
    }
  };
}
