/**
 * Network values and ports: IP addresses, CIDR ranges, hosts and endpoints as plain data, plus the
 * DNS and address resolution interfaces. No I/O, so it runs in every runtime. Adapters live in
 * `@modus.ts/node`.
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
export * as IpInterface from "./IpInterface.ts";
export * as Host from "./Host.ts";
export * as Dns from "./Dns.ts";
export * as AddressResolver from "./AddressResolver.ts";
export { NetError } from "./NetError.ts";
