/**
 * Resolve the platform Web Crypto provider lazily or supply a provider per call.
 * No global configuration or fallback source of randomness is installed.
 * @example
 * ```ts
 * import * as WebCrypto from "@modus.ts/crypto/WebCrypto";
 * const available = WebCrypto.get().isOk();
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import { CryptoError } from "../CryptoError.ts";

/** Options shared by operations that create or import keys. */
export interface KeyOptions {
  /** Allow export or wrapping of the secret or private key. Defaults to false. */
  extractable?: boolean;
  /** Override the platform provider for this call. */
  provider?: Crypto;
}

/** Resolve a provider, returning a typed error when Web Crypto is unavailable. */
export function get(provider?: Crypto): Result<Crypto, CryptoError> {
  const web = provider ?? globalThis.crypto;
  return web?.subtle
    ? Result.ok(web)
    : Result.error(new CryptoError({
      operation: "WebCrypto.get", kind: "ProviderUnavailable", message: "Web Crypto unavailable",
    }));
}
