/**
 * Turn an endpoint into connectable socket addresses. IP hosts pass through; domain names go
 * through a {@link Dns.Dns} port.
 *
 * IPv6 link-local addresses (`fe80::/10`) returned by DNS are dropped: lookups do not report
 * the interface they need. Results keep the resolver's order and are de-duplicated.
 *
 * @example
 * ```ts
 * import { AddressResolver, Dns } from "@modus.ts/net";
 *
 * async function endpoints(dns: Dns.Dns) {
 *   // In Node, pass `Dns.system` from "@modus.ts/node".
 *   return AddressResolver.make(dns).resolve("example.com:443", { family: 4 });
 * }
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import type { AsyncResult } from "modus.ts/Result";
import { dnsError, type Dns, type DnsError } from "./Dns.ts";
import * as Host from "./Host.ts";
import * as Ip from "./Ip.ts";
import { NetError } from "./NetError.ts";

/** An IP address and a port. */
export interface SocketAddress {
  readonly address: Ip.Address;
  readonly port: number;
}

/** Resolve endpoints to socket addresses. */
export interface AddressResolver {
  /**
   * Resolve `host:port` text or a {@link Host.HostPort}.
   *
   * @returns At least one socket address. Fails with `NetError` for an unparseable endpoint or
   *   an IP literal of the wrong `family`, and with `DnsError` when the lookup fails or only
   *   link-local IPv6 addresses came back (`NotFound`).
   */
  resolve(
    target: Host.HostPort | string,
    options?: { readonly family?: 4 | 6 },
  ): AsyncResult<SocketAddress[], NetError | DnsError>;
}

const linkLocal = Ip.parseNetwork("fe80::/10").getOrThrow();

/**
 * Build a resolver on a DNS port.
 * @category construction
 */
export function make(dns: Dns): AddressResolver {
  return {
    resolve(target, options) {
      const family = options?.family;
      return Result.gen(async function* () {
        const { host, port } = typeof target === "string" ? yield* Host.parseHostPort(target) : target;
        if (host.kind === "ip") {
          if (family && host.address.version !== family)
            return yield* Result.error(new NetError({ kind: "InvalidAddress", message: `Expected an IPv${family} address` }));
          return [{ address: host.address, port }];
        }
        const found = yield* await dns.lookup(host.name, family ? { family } : undefined);
        const sockets: SocketAddress[] = [];
        const seen = new Set<string>();
        for (const address of found) {
          if (family && address.version !== family) continue;
          if (Ip.contains(linkLocal, address)) continue;
          const key = Ip.format(address);
          if (!seen.has(key)) sockets.push({ address, port }), seen.add(key);
        }
        if (sockets.length === 0)
          return yield* Result.error(dnsError("NotFound", "lookup", host.name));
        return sockets;
      });
    },
  };
}
