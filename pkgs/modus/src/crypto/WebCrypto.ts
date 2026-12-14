/**
 * Resolve the platform Web Crypto provider lazily or supply a provider per call.
 * No global configuration or fallback source of randomness is installed.
 * @example
 * ```ts
 * import { WebCrypto } from "modus-ts";
 * const available = WebCrypto.get().isOk();
 * ```
 * @module
 */
import { Result } from "../internal/result.ts";
import { CryptoError, ValidationError } from "./CryptoError.ts";

/** Options shared by operations that create or import keys. */
export interface KeyOptions {
  /** Allow export or wrapping of the secret or private key. Defaults to false. */
  extractable?: boolean;
  /** Override the platform provider for this call. */
  provider?: Crypto;
}

/** Resolve a provider, returning a typed error when Web Crypto is unavailable. */
export function get(provider?: Crypto): Result<Crypto, CryptoError> {
  return Result.try({
    try: () => {
      const web = provider ?? globalThis.crypto;
      if (!web?.subtle) throw new ValidationError("ProviderUnavailable", "Web Crypto unavailable");
      return web;
    },
    catch: cause => new CryptoError({ operation: "WebCrypto.get", cause, message: "Web Crypto unavailable" }),
  });
}
