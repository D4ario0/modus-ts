/**
 * Define native errors with literal tags and match failures by variant.
 * Use `Panic` for defects outside the expected failure channel.
 *
 * @example
 * ```ts
 * import { TaggedError } from "modus.ts";
 *
 * class Missing extends TaggedError("Missing")<{ id: number }> {}
 * Missing.is(new Missing({ id: 7 })); // true
 * ```
 * @module
 */
import { ErrorBase, type ValidProps } from "./Error.ts";
import type { Args } from "../internal/fields.ts";
import { match as matchError, type Tagged, type Handlers, type Output } from "../Match/Match.ts";

export { Panic, isPanic } from "./Panic.ts";
export { matchError };

/** Shared native Error behavior inherited by every class created with {@link TaggedError}. */
class TaggedErrorBase<Tag extends string = string> extends ErrorBase {
  /** The literal discriminant used by `match` and {@link matchError}. */
  readonly _tag: Tag;
  /** The native error name, equal to `_tag`. */
  override readonly name: Tag;

  constructor(tag: Tag, props?: object) {
    super(props);
    if (props && Object.hasOwn(props, "_tag")) throw new TypeError("Reserved property: _tag");
    this.name = tag;
    this._tag = tag;
  }

  /**
   * Run the handler for this error's tag. TypeScript requires a handler for
   * every variant and narrows its argument to that variant.
   *
   * @returns The selected handler's return value.
   * @throws {@link Panic} if the handler throws synchronously or the tag has no handler.
   * @see {@link matchError}
   */
  match<E extends Tagged, H extends Handlers<E>>(this: E, handlers: H): Output<H> {
    return matchError(this, handlers);
  }
}

/**
 * A tagged error with an unknown tag and payload. Narrow it with a concrete class guard.
 *
 * @category types
 */
export type AnyTaggedError = TaggedErrorBase;
/**
 * An instance of a tagged error with a readonly payload.
 *
 * @typeParam Tag - The literal value of both `name` and `_tag`.
 * @typeParam Props - Additional fields stored on the error.
 *
 * @category types
 */
export type TaggedErrorInstance<
  Tag extends string,
  Props extends object = {},
> = TaggedErrorBase<Tag> & Readonly<Props>;

/**
 * The generic error constructor returned by {@link TaggedError} for a given tag.
 *
 * @category types
 */
export interface TaggedErrorClass<Tag extends string> {
  /** Construct an error. The payload is optional when all its fields are optional. */
  new <P extends object & ValidProps<P, TaggedErrorBase> = {}>(
    ...args: Args<P>
  ): TaggedErrorInstance<Tag, P>;
  /** Narrow an unknown value to an instance of the receiving class. */
  is: typeof TaggedErrorBase.is;
}

function makeTaggedError<Tag extends string>(tag: Tag): TaggedErrorClass<Tag> {
  return class extends TaggedErrorBase<Tag> {
    constructor(props?: object) {
      super(tag, props);
    }
  } as TaggedErrorClass<Tag>;
}

/**
 * Check whether a value inherits from a Modus tagged error class.
 * A plain object with a matching `_tag` fails this check. Also available as `TaggedError.is`.
 *
 * @category inspection
 */
export function isTaggedError(value: unknown): value is AnyTaggedError {
  return value instanceof TaggedErrorBase;
}

/**
 * Create a native Error subclass with a literal `_tag` and readonly payload fields.
 *
 * @param tag - A distinct name for this failure variant. Also used as the error's `name`.
 * @returns A class to extend with an optional payload type.
 *
 * @remarks
 * Declare `message` and `cause` in the payload to populate the native Error fields.
 * Keys such as `_tag`, `name`, `match` and `toJSON` are reserved.
 * Use `TaggedError.is(value)` for any tagged error and `Missing.is(value)` for one class.
 *
 * @throws The returned constructor throws `TypeError` if a payload field conflicts with a reserved property.
 *
 * @example
 * ```ts
 * import { Result, TaggedError } from "modus.ts";
 *
 * class Missing extends TaggedError("Missing")<{ id: string }> {}
 * class Denied extends TaggedError("Denied") {}
 *
 * function describe(error: Missing | Denied) {
 *   return error.match({
 *     Missing: e => `Unknown item ${e.id}`,
 *     Denied: () => "Access denied",
 *   });
 * }
 *
 * const result = Result.gen(function* () {
 *   yield* new Missing({ id: "42" });
 * });
 * if (!result.ok) console.log(describe(result.error)); // "Unknown item 42"
 * ```
 *
 * @category construction
 */
export const TaggedError = /* @__PURE__ */ Object.assign(makeTaggedError, { is: isTaggedError });
