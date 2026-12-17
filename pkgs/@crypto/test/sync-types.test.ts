import type { Result } from "modus.ts/Result";
import type { CryptoError } from "@modus.ts/crypto/CryptoError";
import * as Sync from "@modus.ts/crypto/Sync";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;
type R<T> = Result<T, CryptoError>;
type Bytes = Uint8Array<ArrayBuffer>;

// Public return types are inferred from Result.fn bodies, so pin them here.
export type Checks = [
  Expect<Equal<ReturnType<typeof Sync.Signature.generateKey>, R<Sync.Signature.KeyPair>>>,
  Expect<Equal<ReturnType<typeof Sync.Signature.publicKey>, R<Bytes>>>,
  Expect<Equal<ReturnType<typeof Sync.Signature.sign>, R<Bytes>>>,
  Expect<Equal<ReturnType<typeof Sync.Signature.verify>, R<boolean>>>,
  Expect<Equal<ReturnType<typeof Sync.KeyAgreement.generateKey>, R<Sync.KeyAgreement.KeyPair>>>,
  Expect<Equal<ReturnType<typeof Sync.KeyAgreement.publicKey>, R<Bytes>>>,
  Expect<Equal<ReturnType<typeof Sync.KeyAgreement.derive>, R<Bytes>>>,
];
