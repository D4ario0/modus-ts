import assert from "node:assert/strict";
import { test } from "node:test";
import { AddressResolver, Host, Ip } from "@modus.ts/net";
import { Dns } from "@modus.ts/node";

test("lookup resolves localhost through the OS resolver", async () => {
  const name = Host.parseDomain("localhost").getOrThrow();
  const found = (await Dns.system.lookup(name)).getOrThrow();
  assert.ok(found.some(a => Ip.format(a) === "127.0.0.1" || Ip.format(a) === "::1"));
  const v4 = (await Dns.system.lookup(name, { family: 4 })).getOrThrow();
  assert.ok(v4.every(a => a.version === 4));
});

test("failures map to DnsError reasons", async () => {
  const missing = await Dns.system.lookup(Host.parseDomain("nope.invalid").getOrThrow());
  const error = missing.errorOrNull();
  assert.equal(error?._tag, "Net.DnsError");
  assert.ok(["NotFound", "Temporary"].includes(error!.reason), error?.reason);
});

test("reverse of loopback and resolver composition", async () => {
  const sockets = (await AddressResolver.make(Dns.system).resolve("localhost:3000", { family: 4 })).getOrThrow();
  assert.equal(sockets[0].port, 3000);
  assert.equal(Ip.format(sockets[0].address), "127.0.0.1");
});
