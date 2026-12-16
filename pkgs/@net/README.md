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
| `NetError` | The error every parser returns, with kind `InvalidAddress` or `InvalidNetwork` |

There is no DNS, address resolution or socket support. Use `@modus.ts/http` for requests.

## Tests

`node --test test/` cross-checks parsing against Node's `net.isIP`, formatting against WHATWG URL serialization, and containment against `net.BlockList`.
