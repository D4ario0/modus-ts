/**
 * Network values without I/O: IP addresses and CIDR ranges as plain data, in every runtime.
 *
 * @example
 * ```ts
 * import { Ip } from "@modus.ts/net";
 *
 * const network = Ip.parseNetwork("2001:db8::/32").getOrThrow();
 * Ip.contains(network, Ip.parse("2001:db8::1").getOrThrow()); // true
 * ```
 * @module
 */
export * as Ip from "./Ip.ts";
export { NetError } from "./NetError.ts";
