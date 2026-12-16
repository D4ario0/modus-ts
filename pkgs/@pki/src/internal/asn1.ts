import { Result } from "modus.ts/Result";
import * as Der from "../Der.ts";

export const malformed = (element: Der.Element, message: string) =>
  Result.error(new Der.MalformedDer({ offset: element.offset, message }));

export function sequence(element: Der.Element, min: number, max = min) {
  if (element.tag !== 0x30) return malformed(element, "Expected SEQUENCE");
  return Der.children(element).flatMap(fields => fields.length >= min && fields.length <= max
    ? Result.ok(fields) : malformed(element, "Unexpected number of fields in SEQUENCE"));
}

export const algorithm = (element: Der.Element) => sequence(element, 1, 2).flatMap(([oid]) => Der.oid(oid));

export const positive = (element: Der.Element) => Der.unsigned(element).flatMap(bytes =>
  bytes[0] ? Result.ok(bytes) : malformed(element, "Expected positive INTEGER"));
