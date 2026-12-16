/**
 * Establish a shared secret with X25519 or ECDH on P-256. Authenticate the
 * peer public key separately and derive application keys with Kdf.hkdf.
 * @example
 * ```ts
 * import { KeyAgreement } from "@modus.ts/crypto";
 * const alice = (await KeyAgreement.generateKey()).getOrThrow();
 * const bob = (await KeyAgreement.generateKey()).getOrThrow();
 * const secret = await KeyAgreement.derive(alice.privateKey, bob.publicKey);
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import { checkKey, fail, native, provide, type KeyOptions } from "../internal.ts";

/** Supported agreement algorithms. */
export const Algorithm = /* @__PURE__ */ Object.freeze({ X25519: "X25519", ECDH: "ECDH" } as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

/** Generate a key pair for deriving shared secrets. */
export const generateKey = (algorithm: Algorithm = "X25519", options: KeyOptions = {}) =>
  Result.gen(async function* () {
    const web = yield* provide("KeyAgreement.generateKey", options.provider);
    if (algorithm !== "ECDH" && algorithm !== "X25519") {
      return fail("KeyAgreement.generateKey", "UnsupportedAlgorithm", "Unknown key agreement algorithm");
    }
    const params = algorithm === "ECDH" ? { name: algorithm, namedCurve: "P-256" } : { name: algorithm };
    return native("KeyAgreement.generateKey", () =>
      web.subtle.generateKey(params, options.extractable ?? false, ["deriveBits"]) as Promise<CryptoKeyPair>);
  });

/** Derive 32 bytes using the local private key and the peer's public key. */
export const derive = (privateKey: CryptoKey, publicKey: CryptoKey, provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("KeyAgreement.derive", provider);
    yield* checkKey("KeyAgreement.derive", privateKey, "X25519", "ECDH");
    const { name } = privateKey.algorithm;
    yield* checkKey("KeyAgreement.derive", publicKey, name);
    if (name === "ECDH" && (privateKey.algorithm as EcKeyAlgorithm).namedCurve !== "P-256") {
      return fail("KeyAgreement.derive", "InvalidKey", "Expected P-256");
    }
    const params = { name, public: publicKey };
    return native("KeyAgreement.derive", () => web.subtle.deriveBits(params, privateKey, 256)).map(bits => new Uint8Array(bits));
  });
