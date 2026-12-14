/**
 * Import and export native CryptoKeys. PEM uses unencrypted PKCS#8 private
 * keys or SPKI public keys. Export requires an extractable key.
 * @example
 * ```ts
 * import { KeyFormat, Signature } from "modus-ts";
 * const keys = (await Signature.generateKey()).unwrap();
 * const pem = (await KeyFormat.encode(keys.publicKey, "pem")).unwrap();
 * const restored = await KeyFormat.decode(pem, "pem", { algorithm: "Ed25519", usages: ["verify"] });
 * ```
 * @module
 */
import * as Base64 from "../encoding/Base64.ts";
import { input, run, ValidationError, type KeyOptions } from "./internal.ts";

/** Supported wire formats. Binary public and private keys use DER. */
export type Format = "raw" | "spki" | "pkcs8" | "pem" | "jwk";
/** Type of the encoded key in each format. */
export interface Encoded {
  raw: Uint8Array;
  spki: Uint8Array;
  pkcs8: Uint8Array;
  pem: string;
  jwk: JsonWebKey;
}

/** Native import parameters and permitted operations for the restored key. */
export interface ImportOptions extends KeyOptions {
  algorithm: AlgorithmIdentifier | RsaHashedImportParams | EcKeyImportParams | HmacImportParams;
  usages: readonly KeyUsage[];
}

/** Export a key. PEM is available for public and private keys only. */
export const encode = <F extends Format>(key: CryptoKey, format: F, provider?: Crypto) =>
  run("KeyFormat.encode", async (web): Promise<Encoded[F]> => {
    if (!key.extractable) throw new ValidationError("InvalidKey", "Key is non-extractable");
    if (format === "jwk") return await web.subtle.exportKey("jwk", key) as Encoded[F];
    if (format === "pem") {
      if (key.type === "secret") throw new ValidationError("InvalidKey", "Expected an asymmetric key");
      const label = key.type === "public" ? "PUBLIC KEY" : "PRIVATE KEY";
      const der = await web.subtle.exportKey(key.type === "public" ? "spki" : "pkcs8", key);
      const body = Base64.encode(new Uint8Array(der)).match(/.{1,64}/g)!.join("\n");
      return ["-----BEGIN " + label + "-----", body, "-----END " + label + "-----"].join("\n") as Encoded[F];
    }
    return new Uint8Array(await web.subtle.exportKey(format, key)) as Encoded[F];
  }, provider);

function parsePem(text: string) {
  const match = /^-----BEGIN (PUBLIC|PRIVATE) KEY-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END \1 KEY-----$/.exec(text.trim());
  if (!match) throw new ValidationError("InvalidKey", "Invalid PEM envelope");
  const data = Base64.decode(match[2].replace(/[\r\n]/g, ""));
  if (data.isErr()) throw new ValidationError("InvalidKey", "Invalid PEM body");
  return { format: match[1] === "PUBLIC" ? "spki" : "pkcs8", bytes: data.value } as const;
}

/** Import one key. Supply the expected algorithm and usages even for JWK and PEM. */
export const decode = <F extends Format>(value: Encoded[NoInfer<F>], format: F, options: ImportOptions) =>
  run("KeyFormat.decode", web => {
    const { algorithm, extractable = false, usages } = options;
    if (format === "jwk")
      return web.subtle.importKey("jwk", value as JsonWebKey, algorithm, extractable, [...usages]);
    const data = format === "pem" ? parsePem(value as string) : { format: format as "spki" | "pkcs8" | "raw", bytes: value as Uint8Array };
    return web.subtle.importKey(data.format, input(data.bytes), algorithm, extractable, [...usages]);
  }, options.provider);
