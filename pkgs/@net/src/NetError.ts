/**
 * The tagged error shared by every module in this package.
 *
 * @module
 */
import { TaggedError } from "modus.ts/Result";

/**
 * Input was not a valid address or network.
 *
 * - `InvalidAddress`: text or bytes are not an IPv4 or IPv6 address.
 * - `InvalidNetwork`: a CIDR range or mask is malformed, out of range, non-contiguous, or has host bits set.
 *
 * @category errors
 */
export class NetError extends /* @__PURE__ */ TaggedError("Net.NetError")<{
  kind: "InvalidAddress" | "InvalidNetwork";
  message: string;
}> {}
