/**
 * Resolve names with `node:dns`. {@link system} implements the `@modus.ts/net` `Dns` port:
 * `lookup` uses the OS resolver (hosts file, order of `getaddrinfo`), while `resolve` and
 * `reverse` query the configured DNS servers directly.
 *
 * Node reports neither record TTLs through this adapter nor the interface of IPv6 link-local
 * results. `resolve` supports A, AAAA, CAA, CNAME, MX, NS, PTR, SOA, SRV and TXT.
 *
 * @example
 * ```ts
 * import { AddressResolver } from "@modus.ts/net";
 * import { Dns } from "@modus.ts/node";
 *
 * const resolver = AddressResolver.make(Dns.system);
 * const sockets = await resolver.resolve("localhost:3000");
 * ```
 * @module
 */
import * as nodeDns from "node:dns/promises";
import { Result } from "modus.ts/Result";
import { Dns, Host, Ip, type NetError } from "@modus.ts/net";

const reason = (cause: unknown): Dns.DnsErrorReason => {
  switch (cause instanceof Error && "code" in cause ? String(cause.code) : "") {
    case "ENOTFOUND": case "ENODATA": return "NotFound";
    case "ETIMEOUT": return "Timeout";
    case "EAI_AGAIN": case "ECONNREFUSED": return "Temporary";
    case "EREFUSED": return "Refused";
    case "ESERVFAIL": return "ServerFailure";
    case "EBADNAME": case "EBADQUERY": case "EBADFAMILY": return "BadName";
    case "EBADRESP": case "EFORMERR": return "InvalidResponse";
    case "ENOTIMP": return "Unsupported";
    default: return "Unknown";
  }
};

const call = <T>(method: Dns.DnsError["method"], hostname: string, recordType: Dns.RecordType | undefined, fn: () => Promise<T>) =>
  Result.try(fn, cause => Dns.dnsError(reason(cause), method, hostname, { recordType, cause }));

const invalidResponse = (method: Dns.DnsError["method"], hostname: string, recordType: Dns.RecordType | undefined, e: NetError) =>
  Dns.dnsError("InvalidResponse", method, hostname, { recordType, cause: e });

function domains(texts: string[], method: Dns.DnsError["method"], hostname: string, type?: Dns.RecordType) {
  const out: Host.DomainName[] = [];
  for (const text of texts) {
    const name = Host.parseDomain(text);
    if (!name.ok) return Result.error(invalidResponse(method, hostname, type, name.error));
    out.push(name.value);
  }
  return Result.ok(out);
}

function addresses(texts: string[], hostname: string, type: Dns.RecordType) {
  const out: Ip.Address[] = [];
  for (const text of texts) {
    const address = Ip.parse(text);
    if (!address.ok) return Result.error(invalidResponse("resolve", hostname, type, address.error));
    out.push(address.value);
  }
  return Result.ok(out);
}

type Convert = Result<Dns.DnsRecord[], Dns.DnsError>;

async function resolveRecords(name: Host.DomainName, type: Dns.RecordType): Promise<Convert> {
  const fail = (cause: unknown) => Result.error(Dns.dnsError(reason(cause), "resolve", name, { recordType: type, cause }));
  const names = (texts: string[], make: (n: Host.DomainName) => Dns.DnsRecord): Convert => {
    const parsed = domains(texts, "resolve", name, type);
    return parsed.ok ? Result.ok(parsed.value.map(make)) : parsed;
  };
  try {
    switch (type) {
      case "A": case "AAAA": {
        const texts = type === "A" ? await nodeDns.resolve4(name) : await nodeDns.resolve6(name);
        const parsed = addresses(texts, name, type);
        return parsed.ok ? Result.ok(parsed.value.map(address => ({ type, address }))) : parsed;
      }
      case "CNAME": return names(await nodeDns.resolveCname(name), n => ({ type, name: n }));
      case "NS": return names(await nodeDns.resolveNs(name), n => ({ type, name: n }));
      case "PTR": return names(await nodeDns.resolvePtr(name), n => ({ type, name: n }));
      case "MX": {
        const mx = await nodeDns.resolveMx(name);
        const parsed = domains(mx.map(r => r.exchange), "resolve", name, type);
        return parsed.ok ? Result.ok(mx.map((r, i) => ({ type, priority: r.priority, exchange: parsed.value[i] }))) : parsed;
      }
      case "SRV": {
        const srv = await nodeDns.resolveSrv(name);
        const parsed = domains(srv.map(r => r.name), "resolve", name, type);
        return parsed.ok
          ? Result.ok(srv.map((r, i) => ({ type, priority: r.priority, weight: r.weight, port: r.port, target: parsed.value[i] })))
          : parsed;
      }
      case "TXT": return Result.ok((await nodeDns.resolveTxt(name)).map(chunks => ({ type, chunks })));
      case "CAA": {
        return Result.ok((await nodeDns.resolveCaa(name)).flatMap(r => {
          const tag = Object.keys(r).find(k => k !== "critical");
          return tag ? [{ type, critical: (r.critical & 128) !== 0, tag, value: String((r as unknown as Record<string, unknown>)[tag]) }] : [];
        }));
      }
      case "SOA": {
        const soa = await nodeDns.resolveSoa(name);
        const primary = Host.parseDomain(soa.nsname);
        if (!primary.ok) return Result.error(invalidResponse("resolve", name, type, primary.error));
        return Result.ok([{
          type, primary: primary.value, admin: soa.hostmaster, serial: soa.serial, refresh: soa.refresh,
          retry: soa.retry, expire: soa.expire, minimumTtl: soa.minttl,
        }]);
      }
    }
  } catch (cause) {
    return fail(cause);
  }
}

/**
 * The `node:dns` implementation of the `Dns` port. Empty answers fail with `NotFound`.
 * @category construction
 */
export const system: Dns.Dns = {
  lookup(host, options) {
    return Result.gen(async function* () {
      const found = yield* call("lookup", host, undefined, () => nodeDns.lookup(host, { all: true, family: options?.family ?? 0 }));
      const out: Ip.Address[] = [];
      for (const { address } of found) {
        const parsed = Ip.parse(address.split("%")[0]);
        if (parsed.ok) out.push(parsed.value);
      }
      if (out.length === 0) return yield* Result.error(Dns.dnsError("NotFound", "lookup", host));
      return out;
    });
  },
  resolve<T extends Dns.RecordType>(name: Host.DomainName, type: T) {
    return Result.gen(async function* () {
      const records = yield* await resolveRecords(name, type);
      if (records.length === 0) return yield* Result.error(Dns.dnsError("NotFound", "resolve", name, { recordType: type }));
      return records as Dns.RecordFor<T>[];
    });
  },
  reverse(address) {
    const text = Ip.format(address);
    return Result.gen(async function* () {
      const names = yield* call("reverse", text, undefined, () => nodeDns.reverse(text));
      const parsed = names.flatMap(n => { const d = Host.parseDomain(n); return d.ok ? [d.value] : []; });
      if (parsed.length === 0)
        return yield* Result.error(Dns.dnsError(names.length ? "InvalidResponse" : "NotFound", "reverse", text));
      return parsed;
    });
  },
};
