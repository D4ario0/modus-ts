# @modus.ts/net

Network values without I/O: parse, format and compare IPv4 and IPv6 addresses and CIDR networks. Pure TypeScript, no Node built-ins, the same in browsers, Workers and Node.

```sh
pnpm add @modus.ts/net modus.ts
```

```ts
import { Ip } from "@modus.ts/net";

const address = Ip.parse("2001:DB8:0:0:0:0:0:1").getOrThrow();
Ip.format(address);                                                  // "2001:db8::1"
Ip.contains(Ip.parseNetwork("2001:db8::/32").getOrThrow(), address); // true
```

| Module | Use it for |
|---|---|
| `Ip` | Strict address and CIDR parsing, RFC 5952 formatting, byte and netmask conversion, containment |
| `IpInterface` | An address with its prefix (`192.0.2.5/24`) and the network it belongs to |
| `Host` | Domain name validation, `host:port` parsing and formatting with bracketed IPv6 |
| `Dns` | The `Dns` port (lookup, record queries, reverse), record types and `DnsError`. Adapter: `@modus.ts/node` `Dns.system` |
| `AddressResolver` | Resolve `host:port` to socket addresses through a `Dns` port |
| `NetError` | The error every parser returns, with kind `InvalidAddress`, `InvalidNetwork`, `InvalidHost` or `InvalidPort` |

`Dns` is an interface only. `@modus.ts/node` provides the `node:dns` adapter. There is no socket support. Use `@modus.ts/http` for requests.

## Tests

`node --test test/` cross-checks parsing against Node's `net.isIP`, formatting against WHATWG URL serialization, and containment against `net.BlockList`.
