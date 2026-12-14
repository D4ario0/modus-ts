/**
 * `modus.ts` returns plain values for ordinary transformations and `Result` for
 * recoverable failures. Import a module from the root or by subpath.
 *
 * ```ts
 * import { Base64, Num, Result, Str } from "modus.ts";
 *
 * const count = Result.gen(function* () {
 *   const text = yield* Base64.decodeStr("NDI=");
 *   const value = yield* Num.parseInteger(Str.trim(text));
 *   return Result.ok(value);
 * });
 * ```
 *
 * Conventions:
 * - Ordinary transformations return plain values. Lookups return `undefined` on a miss.
 * - Recoverable failures use `Result<T, E>` with a module-owned tagged error.
 *   Compose them with `Result.gen`. Yield Results with `yield*` and call plain
 *   transformations directly. For promises of Results use `yield* Result.await(...)`.
 *   Return the composed Result to the caller. Narrow or match it at the edge
 *   where the application can decide how to respond to each error.
 * - `v` is the value being transformed.
 * - A throw is a defect (a bug), never an expected failure. A user callback that throws (or a
 *   schema that throws) becomes a `Panic` with the original error as `cause`; catch it once at
 *   the edge of your application with `isPanic`.
 * - Fallible streams are `Iterable<Result<T, E>>` or `AsyncIterable<Result<T, E>>` and end after
 *   their first `Err`.
 *
 * `encoding/Yaml` is not exported here because it needs the optional peer dependency `yaml`.
 *
 * @module
 */
export type { StandardSchemaV1 } from "better-result";

/** `Result`, `TaggedError`, `matchError`/`matchErrorPartial` for tagged-error unions, and the defect type `Panic` (with `isPanic`). Also available from `modus.ts/result`. */
export { Result, TaggedError, Panic, isPanic, matchError, matchErrorPartial } from "./Result.ts";
export { pipe, flow } from "./Function.ts";
/** Structural equality for records, arrays and value types. */
export * as Equal from "./Equal.ts";
/** Byte-array utilities: concat, compare, search, constant-time equality, UTF-8, random. */
export * as Bytes from "./Bytes.ts";
/** Console helpers with scoped groups and timers. */
export * as Console from "./logging/Console.ts";
/** Structured logging, formatting and output destinations. */
export * as Logger from "./logging/Logger.ts";
/** Severity ordering and minimum log levels. */
export * as LogLevel from "./logging/LogLevel.ts";
/** String operations, Unicode casing and line iteration. */
export * as Str from "./str/index.ts";
/** Numeric predicates, ranges, rounding and modular arithmetic. */
export * as Num from "./num/index.ts";
/** Boolean logic, matching and iterable predicates. */
export * as Bool from "./bool/index.ts";
/** Pseudo-random sampling and independent seeded generators. */
export * as Random from "./random/index.ts";
/** Authenticated AES-GCM encryption. */
export * as Aead from "./crypto/Aead.ts";
/** AES-CTR and AES-CBC for protocol interoperability. */
export * as Cipher from "./crypto/Cipher.ts";
/** Typed cryptographic failures. */
export { CryptoError, isCryptoError } from "./crypto/CryptoError.ts";
/** HKDF and PBKDF2 key derivation. */
export * as Kdf from "./crypto/Kdf.ts";
/** X25519 and P-256 shared secrets. */
export * as KeyAgreement from "./crypto/KeyAgreement.ts";
/** JWK, PEM, SPKI, PKCS#8 and raw key conversion. */
export * as KeyFormat from "./crypto/KeyFormat.ts";
/** AES-KW and RSA-OAEP key wrapping. */
export * as KeyWrap from "./crypto/KeyWrap.ts";
/** Salted password hashing and verification. */
export * as Password from "./crypto/Password.ts";
/** Ed25519, ECDSA and RSA-PSS signatures. */
export * as Signature from "./crypto/Signature.ts";
/** Web Crypto provider access. */
export * as WebCrypto from "./crypto/WebCrypto.ts";
/** SHA-2 digests of bytes or UTF-8 text. */
export * as Digest from "./crypto/Digest.ts";
/** HMAC key management, signing and verification. */
export * as Mac from "./crypto/Mac.ts";
/** Secure random bytes, integers, shuffling and identifiers. */
export * as SecureRandom from "./crypto/SecureRandom.ts";
/** Calendar dates without a time or zone. */
export * as Date from "./datetime/Date.ts";
/** Wall-clock times with nanosecond precision. */
export * as Time from "./datetime/Time.ts";
/** Local date-times and explicit time zone conversions. */
export * as DateTime from "./datetime/DateTime.ts";
/** Exact moments on the UTC timeline. */
export * as Instant from "./datetime/Instant.ts";
/** Fixed spans of elapsed time with nanosecond precision. */
export * as Duration from "./datetime/Duration.ts";
/** The native or polyfilled Temporal implementation used by Modus. */
export { Temporal } from "./internal/temporal.ts";
/** Arbitrary-precision integer helpers. */
export * as BigInt from "./num/BigInt.ts";
/** Scaled decimal arithmetic. */
export * as BigDecimal from "./num/BigDecimal.ts";
/** Exact fractions in lowest terms. */
export * as Rational from "./num/Rational.ts";
export type { RoundingMode } from "./num/internal/arithmetic.ts";
/** Immutable array operations, grouping and ordering. */
export * as Arr from "./array/index.ts";
/** Immutable updates and key-based combinations for native maps. */
export * as Map from "./Map.ts";
/** Immutable transformations and algebra for native sets. */
export * as Set from "./Set.ts";
/** Typed operations on fixed-length arrays. */
export * as Tuple from "./Tuple.ts";
/** Asynchronous FIFO queues with backpressure. */
export * as Queue from "./Queue.ts";
/** Limit concurrent work with FIFO weighted permits. */
export * as Semaphore from "./Semaphore.ts";
/** Share a single asynchronous result across waiters. */
export * as Deferred from "./Deferred.ts";
/** Retry Result operations with fixed or exponential delays and jitter. */
export * as Schedule from "./Schedule.ts";
/** Bounded LRU caching with expiration and shared asynchronous loads. */
export * as Cache from "./Cache.ts";
/** Typed property access and shallow record transformations. */
export * as Obj from "./obj/index.ts";
/** Base64, standard and URL-safe alphabets. */
export * as Base64 from "./encoding/Base64.ts";
/** Hexadecimal. */
export * as Hex from "./encoding/Hex.ts";
/** UTF-8: strings to bytes and back, strictly. */
export * as Utf8 from "./encoding/Utf8.ts";
/** Comma-separated rows of strings. */
export * as Csv from "./encoding/Csv.ts";
/** JSON. */
export * as Json from "./encoding/Json.ts";
/** Strict XML 1.0 reader (whole or chunked) and Canonical XML 1.0 writer. */
export * as Xml from "./encoding/Xml.ts";
/** TOML 1.1 parser. */
export * as Toml from "./encoding/Toml.ts";
/** Helpers for async iterables, plain and Result-aware. */
export * as AsyncIter from "./stream/AsyncIter.ts";
/** Result-aware helpers for sync iterables. */
export * as Iter from "./stream/Iter.ts";
/** Chunked bytes to text to lines. */
export * as TextStream from "./stream/TextStream.ts";
/** Validate with any Standard Schema library. */
export * as Schema from "./Schema.ts";
/** URL parsing, relative references and origins. */
export * as Url from "./http/Url.ts";
/** Edit and decode query parameters. */
export * as UrlParams from "./http/UrlParams.ts";
/** Fetch with typed failures, opt-in status checks and typed named routes. */
export * as HttpClient from "./http/HttpClient.ts";
/** One-shot readers for native requests and responses. */
export * as HttpBody from "./http/HttpBody.ts";
/** Read Cookie headers and serialize request and response cookies. */
export * as Cookies from "./http/Cookies.ts";
/** Classify HTTP status codes. */
export * as HttpStatus from "./http/HttpStatus.ts";
