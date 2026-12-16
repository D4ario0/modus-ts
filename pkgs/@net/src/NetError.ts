/**
 * Distinguish invalid IP addresses, CIDR networks, host names and ports using `NetError.kind`.
 *
 * @module
 */
import { TaggedError } from "modus.ts/Result";

/**
 * Input was not a valid address or network.
 *
 * - `InvalidAddress`: text or bytes are not an IPv4 or IPv6 address.
 * - `InvalidNetwork`: a CIDR range or mask is malformed, out of range, non-contiguous, or has host bits set.
 * - `InvalidHost`: text is neither an IP address nor a valid domain name.
 * - `InvalidPort`: a port is not an integer from 0 to 65535.
 *
 * @category errors
 */
export class NetError extends /* @__PURE__ */ TaggedError("Net.NetError")<{
  kind: "InvalidAddress" | "InvalidNetwork" | "InvalidHost" | "InvalidPort";
  message: string;
}> {}
