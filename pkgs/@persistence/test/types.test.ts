// Compile-time checks, verified by `pnpm typecheck`. The runtime test only keeps node:test happy.
import { test } from "node:test";
import {
  KeyValueStore,
  MemoryAdapter,
  TupleKeyring,
  TypedCache,
  cacheAside,
  defineKey,
  type BoundKey,
  type KeySpec,
  type KeyValue,
  type TTLTable,
} from "@modus.ts/persistence";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const expectType = <T extends true>(): T => true as T;

const profile = defineKey<[userId: string], { name: string }>({ namespace: "user", name: "profile" });
expectType<Equal<KeyValue<ReturnType<typeof profile>>, { name: string }>>();
// @ts-expect-error wrong segment count
profile();
// @ts-expect-error segments are strings
profile(1);

function invariance(n: BoundKey<number>) {
  // @ts-expect-error BoundKey is invariant in its value type
  const s: BoundKey<string> = n;
  return s;
}
void invariance;

type Specs = KeySpec<["user", "profile", id: string], { name: string }> | KeySpec<["user", "seen", id: string], Date>;
expectType<Equal<keyof TTLTable<Specs>, "user:profile" | "user:seen">>();

// Groups are optional.
new TupleKeyring<Specs>({ "user:profile": 1 });
new TupleKeyring<Specs>();
// @ts-expect-error TTLs are numbers
new TupleKeyring<Specs>({ "user:profile": "1" });
// @ts-expect-error unknown group
new TupleKeyring<Specs>({ "user:profile": 1, "user:seen": 1, "user:other": 1 });

const keys = new TupleKeyring<Specs>({ "user:profile": 1, "user:seen": 1 });
expectType<Equal<KeyValue<ReturnType<typeof keys.key<["user", "seen", string]>>>, Date>>();
// @ts-expect-error tuple not in Specs
keys.key(["user", "other", "1"]);

const cache = new TypedCache<Specs>({ store: KeyValueStore.make("Memory", MemoryAdapter()), keys });
// @ts-expect-error loader must return the spec's value type
cache.get(["user", "seen", "1"], async () => "not a date");

async function inference() {
  const result = await cacheAside(KeyValueStore.make("Memory", MemoryAdapter()), profile("1"), async () => ({ name: "Ada" }));
  if (result.ok) expectType<Equal<typeof result.value, { name: string }>>();
  // @ts-expect-error loader must match BoundKey value
  cacheAside(KeyValueStore.make("Memory", MemoryAdapter()), profile("1"), async () => 42);
}
void inference;

test("type tests compile", () => {});
