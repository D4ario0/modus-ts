/**
 * Read, update and subscribe to mutable cells or derive read-only views. Subscriptions
 * run synchronously and receive the current value immediately.
 *
 * A change is detected with {@link equals}, so setting an equal value does nothing.
 * Listeners always receive the latest value. A listener that throws is a defect: the remaining
 * listeners still run, then the first failure is thrown as a `Panic`.
 *
 * @example
 * ```ts
 * import { Ref } from "modus.ts";
 *
 * const count = Ref.make(0);
 * const stop = count.subscribe(n => console.log(n)); // logs 0 now
 * count.update(n => n + 1);                          // logs 1
 * stop();
 * ```
 * @module
 */
import { equals } from "../Equal/Equal.ts";
import { guard } from "../internal/guard.ts";

/**
 * A read-only view: the current value and change notifications.
 *
 * @category types
 */
export interface ReadonlyRef<A> {
  /** Read the current value without subscribing. */
  get(): A;
  /** Call the listener now and after every change. Returns the unsubscribe function. */
  subscribe(listener: (value: A) => void): () => void;
}

/**
 * A readable and writable cell.
 *
 * @category types
 */
export interface Ref<A> extends ReadonlyRef<A> {
  /** Replace the value. Listeners run only when it is not equal to the old one. */
  set(value: A): void;
  /** Replace the value with `transform(current)`. */
  update(transform: (current: A) => A): void;
}

/**
 * Options for {@link make}.
 *
 * @category configuration
 */
export interface Options<A> {
  /** Decide whether two values are the same. Defaults to {@link equals}. */
  equals?: (a: A, b: A) => boolean;
}

/**
 * Create a cell holding `initial`.
 *
 * @category construction
 */
export function make<A>(initial: A, options: Options<NoInfer<A>> = {}): Ref<A> {
  const same = options.equals ?? equals;
  const listeners = new Set<() => void>();
  let value = initial;

  function notify(): void {
    let failure: unknown;
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) continue;
      try {
        listener();
      } catch (error) {
        // Each subscription wraps callback failures in a Panic.
        failure ??= error;
      }
    }
    if (failure !== undefined) throw failure;
  }

  const ref: Ref<A> = {
    get: () => value,
    set(next) {
      if (guard("Ref equality", () => same(value, next))) return;
      value = next;
      notify();
    },
    update(transform) {
      ref.set(guard("Ref update", () => transform(value)));
    },
    subscribe(listener) {
      // Each subscription owns its registration, even for the same callback.
      const run = () => guard("Ref listener", () => listener(value));
      const stop = () => { listeners.delete(run); };
      listeners.add(run);
      try {
        run();
      } catch (error) {
        stop();
        throw error;
      }
      return stop;
    },
  };
  return ref;
}

/**
 * A derived read-only view. `get` returns the same reference until the source changes, and
 * listeners run only when the derived value is not equal to the previous one.
 *
 * @example
 * ```ts
 * const user = Ref.make({ name: "Ada", visits: 1 });
 * const name = Ref.map(user, u => u.name);
 * name.subscribe(n => console.log(n)); // logs "Ada"; later visits don't log
 * ```
 *
 * @category transformation
 */
export function map<A, B>(source: ReadonlyRef<A>, transform: (value: A) => B, options: Options<NoInfer<B>> = {}): ReadonlyRef<B> {
  const same = options.equals ?? equals;
  let from = source.get();
  let to = guard("Ref.map transform", () => transform(from));
  const current = (): B => {
    const latest = source.get();
    if (!Object.is(latest, from)) {
      const next = guard("Ref.map transform", () => transform(latest));
      if (!guard("Ref.map equality", () => same(to, next))) to = next;
      from = latest;
    }
    return to;
  };
  return {
    get: current,
    subscribe(listener) {
      let last: B | undefined;
      let started = false;
      return source.subscribe(() => {
        const next = current();
        if (started && Object.is(next, last)) return;
        started = true;
        last = next;
        listener(next);
      });
    },
  };
}
