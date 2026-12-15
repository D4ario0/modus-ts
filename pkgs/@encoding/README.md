# @modus.ts/encoding

Install `@modus.ts/encoding` alongside `modus.ts` 0.2. Import a codec from the
package root or a subpath such as `@modus.ts/encoding/Json`.

## Results and streams

`Json`, `Toml`, `Yaml` and `Xml` support Standard Schema validation. Use
`decode` for a synchronous schema and `decodeAsync` for an `AsyncResult`
that you can chain before awaiting. Invalid data returns `SchemaError`.
Exceptions and rejected validators return `ValidatorError` with the original cause.

```ts
import { AsyncIter } from "modus.ts";
import { Csv, Json } from "@modus.ts/encoding";
import * as z from "zod";

const config = z.object({ port: z.number() });
const port = await Json.decodeAsync(config, '{"port":8080}').map(c => c.port);
const lines = await AsyncIter.collectResult(Csv.encodeString([["id"], ["42"]]));
```

Changes in 0.2 include the following.

- `Hex.random(n)` returns a `Result` with a hex string or `Bytes.RandomBytesError`.
- `Csv.encodeString` and `Csv.encode` yield a Result per record and stop after
  the first `Csv.StringifyError`. Invalid reader options return a `CsvError`
  with kind `Options` before consuming the source.
- `Xml.elements` yields a parse error for an empty path. `Xml.toValueAsync`
  and compiled XML decoders return `AsyncResult`.

## Base45

Base45 ([RFC 9285](https://www.rfc-editor.org/rfc/rfc9285)) encodes bytes using only characters of
the QR code alphanumeric set. A QR code stores those at 5.5 bits per character, against 8 for byte
mode, so the same data fits a smaller code. It is the encoding behind EU Digital COVID Certificates.

```ts
import * as Base45 from "@modus.ts/encoding/Base45";

Base45.encode("Hello!!");             // "%69 VD92EX0"
Base45.decodeStr("%69 VD92EX0");      // Ok("Hello!!")
Base45.decode("QED8WEX0");            // Ok(Uint8Array) holding "ietf!"
```

| Function | Returns |
|---|---|
| `encode(v)` | `string`. `v` is text (encoded as UTF-8) or bytes. |
| `decode(v)` | `Result<Uint8Array, Base45.DecodeError>` |
| `decodeStr(v)` | `Result<string, Base45.DecodeError>`. Fails when the bytes are not valid UTF-8. |
| `alphabet` | The 45 characters, in digit order |

Things to know:

- **Output is uppercase and decoding is case-sensitive.** The RFC requires this. A lowercase string
  is rejected, not corrected.
- **Decoding is strict.** A length that leaves one character over, a character outside the
  alphabet, or a group whose value overflows its byte width is a `DecodeError`. Values are never
  truncated, so two different strings cannot decode to the same bytes.
- **`DecodeError.position`** points at the offending character or group when it is known.
- **The alphabet contains a space.** Do not trim an encoded string before decoding it.

```ts
import { Base45 } from "@modus.ts/encoding";

Base45.decode("GGW");
// Err(DecodeError): "Base45 value out of range at position 0: 65536 > 0xffff"
```

## Errors

Import `isEncodingError` and the `EncodingError` union type from `@modus.ts/encoding`.
The guard recognizes errors defined by this package. Errors from dependencies
such as schema validators keep their own types and tags.

The shared constructors in `@modus.ts/encoding/EncodingError` are also available through
their original modules. For example, `Xml.ParseError` retains its original `_tag`.
