/**
 * Inject dependencies into a class and run Result generators with the service as `this`.
 *
 * @example
 * ```ts
 * import { Service } from "modus.ts";
 *
 * class Greeter extends Service<{ name: string }> {
 *   greet() { return `Hi ${this.deps.name}`; }
 * }
 * Greeter.make({ name: "Ada" }).greet(); // "Hi Ada"
 * ```
 * @module
 */
import { Result } from "../Result/Result.ts";

/**
 * Extend with the dependencies your service needs. The inherited constructor
 * accepts them as one object and keeps the original references.
 *
 * @category construction
 */
export abstract class Service<Dependencies extends object> {
  /** Construct the calling subclass with its own constructor arguments. */
  static make<Args extends unknown[], S>(
    this: new (...args: Args) => S,
    ...args: NoInfer<Args>
  ): S {
    return new this(...args);
  }

  protected readonly deps: Readonly<Dependencies>;

  constructor(deps: Dependencies) {
    this.deps = deps;
  }

  /** Run a Result generator with the service instance as its receiver. */
  protected gen<T extends Generator | AsyncGenerator>(fn: (this: this) => T) {
    return Result.gen(this, fn);
  }

  /** Capture thrown exceptions and rejected promises, optionally mapping the cause. */
  protected genCatching<T extends Generator | AsyncGenerator, E = Error>(
    fn: (this: this) => T,
    transformError?: (cause: unknown) => E,
  ) {
    return Result.genCatching(this, fn, transformError);
  }
}
