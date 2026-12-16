/**
 * An address together with its network prefix, as written on a network interface:
 * `192.0.2.5/24`. Unlike {@link Ip.Network}, host bits may be set.
 *
 * @example
 * ```ts
 * import { IpInterface, Ip } from "@modus.ts/net";
 *
 * const nic = IpInterface.parse("192.0.2.5/24").getOrThrow();
 * Ip.formatNetwork(IpInterface.network(nic)); // "192.0.2.0/24"
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import * as Ip from "./Ip.ts";
import { NetError } from "./NetError.ts";

/** An address and a prefix length (0 to 32 for IPv4, 0 to 128 for IPv6). */
export interface IpInterface {
  readonly address: Ip.Address;
  readonly prefix: number;
}

/**
 * Pair an address with a prefix.
 * @returns The interface, or `InvalidNetwork` if the prefix is out of range for the address version.
 * @category construction
 */
export function make(address: Ip.Address, prefix: number): Result<IpInterface, NetError> {
  if (!Number.isSafeInteger(prefix) || prefix < 0 || prefix > address.bytes.length * 8)
    return Result.error(new NetError({ kind: "InvalidNetwork", message: "Prefix out of range" }));
  return Result.ok({ address, prefix });
}

/**
 * Parse `address/prefix`. Host bits may be set.
 * @returns The interface, `InvalidAddress` for the address part, or `InvalidNetwork` for the prefix.
 * @category parsing
 */
export function parse(text: string): Result<IpInterface, NetError> {
  const slash = typeof text === "string" ? text.indexOf("/") : -1;
  if (slash < 0 || !/^(0|[1-9]\d{0,2})$/.test(text.slice(slash + 1)))
    return Result.error(new NetError({ kind: "InvalidNetwork", message: "Expected address/prefix" }));
  return Ip.parse(text.slice(0, slash)).flatMap(address => make(address, Number(text.slice(slash + 1))));
}

/**
 * Write `address/prefix` with the canonical address form.
 * @category conversion
 */
export function format(value: IpInterface): string {
  return Ip.format(value.address) + "/" + value.prefix;
}

/**
 * The network the interface belongs to: host bits cleared.
 * @category conversion
 */
export function network(value: IpInterface): Ip.Network {
  const bytes = value.address.bytes.slice();
  for (let i = 0; i < bytes.length; i++) {
    const keep = Math.max(0, Math.min(8, value.prefix - i * 8));
    bytes[i] &= (0xff << (8 - keep)) & 0xff;
  }
  return { address: { version: value.address.version, bytes }, prefix: value.prefix };
}
