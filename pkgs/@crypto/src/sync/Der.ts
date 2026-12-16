/**
 * Read a single ASN.1 element with one-byte tags. DER length and primitive
 * checks are enabled by default. Opt into BER for older PKCS#12 containers.
 * The caller is responsible for the schema of the enclosing format.
 *
 * Parsing is bounded: nesting is limited to 32 levels and a single input to 65,536 elements,
 * so hostile input cannot exhaust the stack or memory. Errors are {@link MalformedDer} values
 * with the byte offset of the problem.
 *
 * @example
 * ```ts
 * import { Der } from "@modus.ts/crypto/Sync";
 *
 * const fields = Der.parse(bytes).flatMap(Der.children);
 * const version = fields.flatMap(([first]) => Der.integer(first)); // Result<bigint, MalformedDer>
 * ```
 * @module
 */
import { Result, TaggedError } from "modus.ts/Result";

/** The input is not valid DER (or BER, when enabled), or an element has an unexpected type. */
export class MalformedDer extends TaggedError("Der.MalformedDer")<{
  message: string;
  /** Byte offset relative to the input view. */
  offset: number;
}> {}

type Decoded<T> = Result<T, MalformedDer>;
const invalid = (offset: number, message: string) => Result.error(new MalformedDer({ offset, message }));
const nested = Symbol("children");

/** Byte views borrow the input buffer. Keep it unchanged while using the tree. */
export interface Element {
  /** The single identifier byte, e.g. `0x30` for SEQUENCE or `0xa0` for context-specific [0]. */
  readonly tag: number;
  /** Byte offset of the header relative to the parsed input. */
  readonly offset: number;
  /** Complete encoding, including the end marker for indefinite lengths. */
  readonly raw: Uint8Array;
  /** Value bytes without the header or end marker. */
  readonly content: Uint8Array;
  readonly [nested]: readonly Element[] | undefined;
}

/** Parser options. */
export interface Options {
  /**
   * `"der"` (default) rejects non-minimal lengths, non-canonical booleans and indefinite
   * lengths. `"ber"` accepts them, plus constructed OCTET STRINGs, for older PKCS#12 files.
   */
  readonly encoding?: "der" | "ber";
}

/**
 * Decode one complete element, including all constructed children.
 *
 * @param bytes - The encoding. Trailing bytes after the element are rejected.
 * @param options - Choose BER for legacy containers. DER by default.
 * @returns The root element, whose byte views borrow `bytes`, or a MalformedDer error.
 * @example
 * ```ts
 * Der.parse(Uint8Array.of(0x02, 0x01, 0x05)).flatMap(Der.integer); // Ok(5n)
 * ```
 */
export function parse(bytes: Uint8Array, options: Options = {}): Decoded<Element> {
  const ber = options.encoding === "ber";
  let count = 0;

  function read(start: number, limit: number, depth: number): Decoded<Element> {
    if (depth > 32) return invalid(start, "Nesting exceeds 32 levels");
    if (++count > 65_536) return invalid(start, "Too many elements");
    if (limit - start < 2) return invalid(start, "Truncated header");
    const tag = bytes[start];
    if ((tag & 31) === 31) return invalid(start, "High tag numbers are unsupported");
    const constructed = (tag & 32) !== 0;
    if ((tag & 192) === 0) {
      const type = tag & 31;
      if (type === 0 || type === 15) return invalid(start, "Unexpected or reserved universal tag");
      const container = type === 16 || type === 17 || type === 8 || type === 11 || type === 29;
      if (constructed !== container && !(ber && tag === 0x24))
        return invalid(start, "Invalid primitive or constructed form");
    }

    let pos = start + 2;
    let length = bytes[start + 1];
    const indefinite = length === 0x80;
    if (indefinite) {
      if (!ber || !constructed) return invalid(start, "Indefinite length requires constructed BER");
    } else if (length > 0x80) {
      const size = length & 127;
      if (size === 127 || size > limit - pos) return invalid(start, "Invalid length header");
      if (!ber && bytes[pos] === 0) return invalid(pos, "Leading zero in length");
      length = 0;
      for (let i = 0; i < size; i++) {
        length = length * 256 + bytes[pos++];
        if (length > limit - pos) return invalid(start, "Length exceeds enclosing element");
      }
      if (!ber && length < 128) return invalid(start, "Non-minimal length");
    }

    const body = pos;
    const end = indefinite ? limit : body + length;
    if (end > limit) return invalid(start, "Truncated content");
    const parts: Element[] | undefined = constructed ? [] : undefined;
    if (parts) {
      while (pos < end) {
        if (indefinite && pos + 1 < end && bytes[pos] === 0 && bytes[pos + 1] === 0) break;
        const child = read(pos, end, depth + 1);
        if (!child.ok) return child;
        if (tag === 0x24 && child.value.tag !== 4 && child.value.tag !== 0x24)
          return invalid(pos, "Expected OCTET STRING fragment");
        parts.push(child.value);
        pos += child.value.raw.length;
      }
      if (indefinite && pos === end) return invalid(pos, "Missing end-of-contents marker");
    } else {
      pos = end;
    }
    const content = bytes.subarray(body, pos);
    const problem = primitiveError(tag, content, ber);
    if (problem) return invalid(body, problem);
    const raw = bytes.subarray(start, pos + (indefinite ? 2 : 0));
    return Result.ok({ tag, offset: start, raw, content, [nested]: parts });
  }

  const root = read(0, bytes.length, 0);
  if (!root.ok) return root;
  const end = root.value.raw.length;
  return end === bytes.length ? root : invalid(end, "Trailing data");
}

function primitiveError(tag: number, value: Uint8Array, ber: boolean): string | undefined {
  const first = value[0];
  switch (tag) {
    case 1:
      if (value.length !== 1 || (!ber && first !== 0 && first !== 255)) return "Invalid BOOLEAN";
      break;
    case 2:
    case 10:
      if (!value.length || (value.length > 1 &&
        ((first === 0 && value[1] < 128) || (first === 255 && value[1] >= 128))))
        return "Empty or non-minimal integer";
      break;
    case 3:
      if (!value.length || first > 7 || (value.length === 1 && first !== 0) ||
        (!ber && (value[value.length - 1] & ((1 << first) - 1)) !== 0)) return "Invalid BIT STRING";
      break;
    case 5:
      if (value.length) return "Expected empty NULL";
      break;
    case 6: {
      if (!value.length || value.length > 4096) return "Invalid OID length";
      let size = 0;
      for (const byte of value) {
        if (!size && byte === 128) return "Non-minimal OID component";
        if (++size > 128) return "OID component too large";
        if (byte < 128) size = 0;
      }
      if (size) return "Truncated OID component";
    }
  }
}

/**
 * Direct children, already checked against the parent's byte boundaries.
 *
 * @returns The children in order, or a MalformedDer error for a primitive element.
 */
export function children(element: Element): Decoded<readonly Element[]> {
  const parts = element[nested];
  return parts ? Result.ok(parts) : invalid(element.offset, "Expected a constructed element");
}

/**
 * Unwrap one context-specific EXPLICIT field by tag number, e.g. 0 for [0].
 * IMPLICIT fields have no wrapper, so read their `content` directly instead.
 *
 * @param tag - Tag number from 0 to 30.
 * @returns The single wrapped element, or a MalformedDer error when the tag differs or the
 *   wrapper does not hold exactly one element.
 */
export function explicit(element: Element, tag: number): Decoded<Element> {
  const parts = element[nested];
  if (!Number.isInteger(tag) || tag < 0 || tag > 30 || element.tag !== 0xa0 + tag || parts?.length !== 1)
    return invalid(element.offset, "Expected a single explicitly tagged value");
  return Result.ok(parts[0]);
}

/**
 * Decode a signed, two's-complement INTEGER without losing precision.
 * Values up to 16 KiB of content are accepted. Use {@link unsigned} for key material.
 *
 * @returns The value as a bigint, or a MalformedDer error when the element is not an INTEGER.
 */
export function integer(element: Element): Decoded<bigint> {
  const { tag, content, offset } = element;
  if (tag !== 2) return invalid(offset, "Expected INTEGER");
  if (content.length > 16_384) return invalid(offset, "INTEGER too large for bigint conversion");
  let value = content[0] >= 128 ? -1n : 0n;
  for (const byte of content) value = (value << 8n) | BigInt(byte);
  return Result.ok(value);
}

/**
 * Magnitude bytes of a nonnegative INTEGER, removing only a sign padding byte.
 *
 * @returns A view into the input buffer, or a MalformedDer error for negative values or other types.
 */
export function unsigned(element: Element): Decoded<Uint8Array> {
  const { tag, content, offset } = element;
  if (tag !== 2 || content[0] >= 128) return invalid(offset, "Expected a nonnegative INTEGER");
  return Result.ok(content.length > 1 && content[0] === 0 ? content.subarray(1) : content);
}

/**
 * Decode an OBJECT IDENTIFIER, including multi-byte first subidentifiers.
 *
 * @returns Dotted decimal text such as `"1.2.840.113549.1.1.1"`, or a MalformedDer error.
 */
export function oid(element: Element): Decoded<string> {
  if (element.tag !== 6) return invalid(element.offset, "Expected OBJECT IDENTIFIER");
  const arcs: bigint[] = [];
  let value = 0n;
  for (const byte of element.content) {
    value = (value << 7n) | BigInt(byte & 127);
    if (byte >= 128) continue;
    if (!arcs.length) {
      const first = value < 40n ? 0n : value < 80n ? 1n : 2n;
      arcs.push(first);
      value -= first * 40n;
    }
    arcs.push(value);
    value = 0n;
  }
  return Result.ok(arcs.join("."));
}

/**
 * Read an OCTET STRING. Constructed BER fragments are joined in one allocation.
 *
 * @returns A view into the input for a primitive string, a new array for a constructed one,
 *   or a MalformedDer error for other types.
 */
export function octets(element: Element): Decoded<Uint8Array> {
  if (element.tag === 4) return Result.ok(element.content);
  if (element.tag !== 0x24) return invalid(element.offset, "Expected OCTET STRING");
  const fragments: Uint8Array[] = [];
  let size = 0;
  function collect(part: Element) {
    if (part.tag === 4) {
      fragments.push(part.content);
      size += part.content.length;
    } else {
      part[nested]?.forEach(collect);
    }
  }
  collect(element);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const fragment of fragments) {
    result.set(fragment, offset);
    offset += fragment.length;
  }
  return Result.ok(result);
}

/**
 * Read primitive BIT STRING payload bytes and the count of unused trailing bits.
 *
 * @returns The payload as a view into the input and the 0–7 unused bits in its last byte,
 *   or a MalformedDer error for other types.
 */
export function bitString(element: Element): Decoded<{ bytes: Uint8Array; unusedBits: number }> {
  if (element.tag !== 3) return invalid(element.offset, "Expected BIT STRING");
  return Result.ok({ bytes: element.content.subarray(1), unusedBits: element.content[0] });
}
