import assert from "node:assert/strict";
import { isPanic } from "modus.ts/Result";
import { test } from "node:test";
import { NamedTuple, Tuple } from "@modus.ts/data-structures";
import * as direct from "@modus.ts/data-structures/NamedTuple";

const Invoice = NamedTuple.define("customer", "amount", "currency");

test("fields, indices and iteration preserve the same positions and types", () => {
  assert.equal(NamedTuple, direct);
  const invoice = Invoice.make("Dario", 120, "USD");
  const [customer, amount, currency] = invoice;
  const name: "Dario" = invoice.customer;
  const price: 120 = invoice.amount;
  const code: "USD" = invoice[2];
  assert.deepEqual([name, price, code], [customer, amount, currency]);
  assert.deepEqual([...invoice], ["Dario", 120, "USD"]);
  const positional: 120 = Tuple.get(invoice, 1);
  assert.equal(positional, price);
  assert.deepEqual(invoice.map(String), ["Dario", "120", "USD"]);
  assert.equal(NamedTuple.fields(invoice), Invoice.fields);
  assert.deepEqual(Invoice.fields, ["customer", "amount", "currency"]);
  assert.equal(Invoice.make("Ada", 10, "EUR").amount, 10);
});

test("ordinary arrays and named records serialize independently", () => {
  const invoice = Invoice.make("Ana", 15, "EUR");
  assert.deepEqual(Object.keys(invoice), ["0", "1", "2"]);
  assert.equal(JSON.stringify(invoice), '["Ana",15,"EUR"]');
  const record = NamedTuple.toRecord(invoice);
  const amount: 15 = record.amount;
  assert.deepEqual(record, { customer: "Ana", amount, currency: "EUR" });
  assert.deepEqual(NamedTuple.toRecord(NamedTuple.define().make()), {});
});

test("freezing protects labels and values without cloning nested objects", () => {
  const item = { status: "pending" };
  const job = NamedTuple.define("item", "owner").make(item, undefined);
  assert.ok(Object.isFrozen(job) && Object.isFrozen(NamedTuple.fields(job)));
  assert.equal(Reflect.set(job, 0, null), false);
  assert.equal(Reflect.set(job, "item", null), false);
  item.status = "ready";
  assert.equal(job.item, item);
  assert.equal(job[0].status, "ready");
  assert.ok(Object.hasOwn(job, "owner"));
});

test("invalid dynamic field names and arity are rejected", () => {
  for (const names of [["a", "a"], [""], [" "], ["0"], ["length"], ["map"], ["constructor"],
    ["__proto__"], ["then"], ["toJSON"]]) {
    assert.throws(() => NamedTuple.define(...names), isPanic);
  }
  assert.throws(() => Reflect.apply(Invoice.make, null, ["missing"]), isPanic);
  assert.throws(() => Reflect.apply(Invoice.make, null, [1, 2, 3, 4]), isPanic);
});

if (false) {
  // @ts-expect-error duplicate name
  NamedTuple.define("x", "x");
  // @ts-expect-error reserved array property
  NamedTuple.define("map");
  // @ts-expect-error missing currency
  Invoice.make("Ada", 1);
  const invoice = Invoice.make("Ada", 1, "USD");
  // @ts-expect-error named fields are readonly
  invoice.amount = 1;
  // @ts-expect-error numeric positions are readonly
  invoice[1] = 1;
  // @ts-expect-error out-of-range index
  Tuple.get(invoice, 3);
  // @ts-expect-error unknown field
  invoice.total;
}
