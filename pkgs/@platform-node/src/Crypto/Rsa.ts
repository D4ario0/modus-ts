/**
 * RSA keys, signatures and OAEP encryption on `node:crypto`, including the legacy
 * RSA-SHA1 and OAEP-SHA1 that older systems still require. Keys are Node `KeyObject`s.
 *
 * @example
 * ```ts
 * const key = Rsa.importPrivateKey(pkcs8Der).getOrThrow();
 * const signature = Rsa.sign("SHA-256", key, "payload").getOrThrow();
 * Rsa.verify("SHA-256", Rsa.publicKey(key).getOrThrow(), "payload", signature); // Ok(true)
 * ```
 * @module
 */
import {
  constants, createPrivateKey, createPublicKey, privateDecrypt, publicEncrypt,
  sign as nodeSign, verify as nodeVerify, type KeyObject,
} from "node:crypto";
import { nameOf, type Algorithm } from "./Hash.ts";
import { node, plain, type Input } from "./internal.ts";

/** Import a private key from PKCS#8 DER bytes or a PEM string. */
export const importPrivateKey = (pkcs8: string | Uint8Array) =>
  node("rsa.importPrivateKey", () =>
    typeof pkcs8 === "string" ? createPrivateKey(pkcs8)
      : createPrivateKey({ key: Buffer.from(pkcs8), format: "der", type: "pkcs8" }), "InvalidKey");

/** Import a public key from SPKI DER bytes or a PEM string. */
export const importPublicKey = (spki: string | Uint8Array) =>
  node("rsa.importPublicKey", () =>
    typeof spki === "string" ? createPublicKey(spki)
      : createPublicKey({ key: Buffer.from(spki), format: "der", type: "spki" }), "InvalidKey");

/** The public half of a private key. */
export const publicKey = (key: KeyObject) => node("rsa.publicKey", () => createPublicKey(key), "InvalidKey");

/** Export a public key as a JSON Web Key. */
export const exportJwk = (key: KeyObject) =>
  node("rsa.exportJwk", () => createPublicKey(key).export({ format: "jwk" }), "InvalidKey");

/** Signature padding. `pkcs1` is RSASSA-PKCS1-v1_5, `pss` is RSASSA-PSS. */
export type Padding = "pkcs1" | "pss";

const padding = (p: Padding) => p === "pss" ? constants.RSA_PKCS1_PSS_PADDING : constants.RSA_PKCS1_PADDING;

/** Sign with RSA. `SHA-1` is legacy interoperability only. */
export const sign = (algorithm: Algorithm, key: KeyObject, data: Input, options: { padding?: Padding } = {}) =>
  node("rsa.sign", () => plain(nodeSign(nameOf(algorithm), Buffer.from(data), {
    key, padding: padding(options.padding ?? "pkcs1"),
  })), "InvalidKey");

/** Verify a signature. A bad signature is `Ok(false)`; only unusable keys are errors. */
export const verify = (
  algorithm: Algorithm, key: KeyObject, data: Input, signature: Uint8Array, options: { padding?: Padding } = {},
) => node("rsa.verify", () => nodeVerify(nameOf(algorithm), Buffer.from(data), {
  key, padding: padding(options.padding ?? "pkcs1"),
}, signature), "InvalidKey");

/** RSA-OAEP encryption. `hash` defaults to SHA-256; `SHA-1` is legacy interoperability only. */
export const encrypt = (key: KeyObject, data: Input, options: { hash?: Algorithm } = {}) =>
  node("rsa.encrypt", () => plain(publicEncrypt({
    key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: nameOf(options.hash ?? "SHA-256"),
  }, Buffer.from(data))), "InvalidKey");

/** RSA-OAEP decryption. */
export const decrypt = (key: KeyObject, data: Uint8Array, options: { hash?: Algorithm } = {}) =>
  node("rsa.decrypt", () => plain(privateDecrypt({
    key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: nameOf(options.hash ?? "SHA-256"),
  }, data)), "DecryptionFailed");
