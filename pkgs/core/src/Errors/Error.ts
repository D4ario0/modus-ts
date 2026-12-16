import { ResultFactory } from "../internal/result.ts";

import { defineFields, type Args } from "../internal/fields.ts";

type Failure<E> = { error: E; async: false };

/** Native error behavior shared by plain and tagged domain errors. */
export class ErrorBase extends Error {
  /** The supplied message, or an empty string when omitted. */
  declare readonly message: string;
  /** The original failure supplied through the native Error options. */
  declare readonly cause?: unknown;

  constructor(props?: { message?: string; cause?: unknown }) {
    super(props?.message, props);
    this.name = new.target.name;
    defineFields(this, props, true);
  }

  /** Check whether a value is an instance of this specific error class. */
  static is<T extends ErrorBase>(
    this: abstract new (...args: never[]) => T,
    value: unknown,
  ): value is T {
    return value instanceof this;
  }

  /**
   * Return the payload, tag, name, message, stack and cause for `JSON.stringify`.
   * An Error cause becomes a plain object with its name, message and stack.
   * Other causes pass through unchanged. Redact sensitive fields before logging.
   */
  toJSON(): Record<string, unknown> {
    const { name, message, stack, cause } = this;
    return {
      ...Object.fromEntries(Object.entries(this)),
      name,
      message,
      stack,
      cause:
        cause instanceof Error
          ? { name: cause.name, message: cause.message, stack: cause.stack }
          : cause,
    };
  }

  /** Delegate with `yield* error` in `Result.gen` to stop with this error as the failure. */
  *[Symbol.iterator](): Generator<Failure<this>, never, unknown> {
    return yield* ResultFactory.error(this);
  }
}

export type ValidProps<P, Base> = {
  [K in keyof P]: K extends "message"
    ? string
    : K extends "cause"
      ? unknown
      : K extends keyof Base
        ? never
        : unknown;
};

/**
 * Extend a native error with readonly fields and optional native `message` and `cause`.
 * Use `yield* error` inside `Result.gen` to return a failed result.
 *
 * @throws `TypeError` when constructing an instance with a reserved payload field.
 *
 * @example
 * ```ts
 * import { Data } from "modus.ts";
 * class InvalidAge extends Data.Error<{ age: number }> {}
 * const error = new InvalidAge({ age: -1 });
 * ```
 *
 * @category construction
 */
export const DataError = ErrorBase as {
  new <P extends object & ValidProps<P, ErrorBase> = {}>(...args: Args<P>): ErrorBase & Readonly<P>;
  is: typeof ErrorBase.is;
};
