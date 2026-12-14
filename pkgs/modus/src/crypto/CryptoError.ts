/**
 * Shared errors for cryptographic operations. Inspect `reason._tag` to handle
 * a failure, and use `operation` to identify the call that failed.
 * @module
 */
import { TaggedError } from "../internal/result.ts";

/** Stable failure categories independent of the provider's exception messages. */
export type Reason =
  | "InvalidArgument" | "InvalidKey" | "UnsupportedAlgorithm" | "ProviderUnavailable"
  | "DecryptionFailed" | "UnwrapFailed" | "InvalidPasswordHash" | "ProviderError";

/** A failed operation, including its original exception when available. */
export class CryptoError extends TaggedError("Crypto.CryptoError")<{
  operation: string;
  message: string;
  cause: unknown;
}> {
  /** Classify Web Crypto exceptions without matching localized messages. */
  get reason(): { readonly _tag: Reason } {
    const { cause, operation } = this;
    if (cause instanceof ValidationError) return { _tag: cause.reason };
    const name = cause instanceof Error || (typeof DOMException !== "undefined" && cause instanceof DOMException)
      ? cause.name : "";
    switch (name) {
      case "NotSupportedError": return { _tag: "UnsupportedAlgorithm" };
      case "InvalidAccessError":
      case "DataError": return { _tag: "InvalidKey" };
      case "TypeError":
      case "RangeError":
      case "SyntaxError": return { _tag: "InvalidArgument" };
      case "OperationError":
        if (operation.endsWith(".decrypt")) return { _tag: "DecryptionFailed" };
        if (operation.endsWith(".unwrap")) return { _tag: "UnwrapFailed" };
    }
    return { _tag: "ProviderError" };
  }
}

/** @internal */
export class ValidationError extends Error {
  readonly reason: Reason;
  constructor(reason: Reason, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Check for a Modus crypto error. */
export const isCryptoError = (v: unknown): v is CryptoError => v instanceof CryptoError;
