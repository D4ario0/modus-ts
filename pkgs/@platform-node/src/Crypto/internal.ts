import { Result } from "modus.ts/Result";
import { CryptoError, type Reason } from "@modus.ts/crypto/CryptoError";

/** Text is encoded as UTF-8. Bytes are used as they are. */
export type Input = string | Uint8Array;

/** Run one `node:crypto` call and turn a throw into a `CryptoError` classified from Node's error code. */
export const node = <T>(operation: string, fn: () => T, failure: Reason = "ProviderError"): Result<T, CryptoError> =>
  Result.try(fn, cause => {
    const code = cause instanceof Error && "code" in cause ? String(cause.code) : "";
    const kind: Reason =
      code === "ERR_CRYPTO_UNKNOWN_CIPHER" || code === "ERR_OSSL_EVP_UNSUPPORTED" || code === "ERR_OSSL_UNSUPPORTED"
        ? "UnsupportedAlgorithm"
        : code.startsWith("ERR_INVALID_ARG") || code === "ERR_CRYPTO_INVALID_KEYLEN" || code === "ERR_CRYPTO_INVALID_IV"
          ? "InvalidArgument"
          : failure;
    return new CryptoError({ operation, kind, cause, message: `node:crypto failed during ${operation}` });
  });

/** An expected failure detected here, such as an empty key. */
export const fail = (operation: string, kind: Reason, detail: string): Result<never, CryptoError> =>
  Result.error(new CryptoError({ operation, kind, message: `${operation}: ${detail}` }));

/** Plain `Uint8Array` copy of a Node `Buffer`, so results never expose Buffer's pooled memory. */
export const plain = (buffer: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(buffer);
