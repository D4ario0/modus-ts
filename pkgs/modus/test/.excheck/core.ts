import { Map, Set, Tuple, Semaphore, Num, HttpClient } from "/home/D4ario0/Projects/std/pkgs/modus/src/index.ts";


declare const __check: (actual: unknown, expected: unknown, where: string) => void;
declare const reloadDashboard: () => Promise<void>;
declare const upload: (f: unknown) => Promise<void>;
declare const file: { sizeInMb: number };
declare const saveInvoice: (i: unknown) => Promise<void>;
declare const invoice: unknown;

// pkgs/modus/src/Map.ts:20
export async function ex_core_1() {
  
  const stock = Map.make(["pear", 2], ["lime", 1]);
  const restocked = stock
    .modify("pear", n => n + 10)
    .upsert("kiwi", 5, n => n + 5)
    .filter(n => n > 1);
  
  __check(restocked.toRecord(), ["{ pear: 12, kiwi: 5 }"], "Map.ts:20");
  __check(stock.get("pear"), ["2: the original is unchanged"], "Map.ts:20");
}

// pkgs/modus/src/Map.ts:55
export async function ex_core_2() {
  const prices = Map.make(["apple", 10], ["pear", 5]);
  const doubled = prices.set("banana", 20).map(price => price * 2);
  
  __check(doubled.toRecord(), ["{ apple: 20, pear: 10, banana: 40 }"], "Map.ts:55");
  __check(prices.size, ["2"], "Map.ts:55");
}

// pkgs/modus/src/Map.ts:190
export async function ex_core_3() {
  const counts = Map.empty<string, number>().set("a", 1);
  __check(counts.get("a"), ["1"], "Map.ts:190");
}

// pkgs/modus/src/Map.ts:203
export async function ex_core_4() {
  const sizes = Map.make(["s", 36], ["m", 40], ["s", 38]);
  __check(sizes.toArray(), ["[[\"s\", 38], [\"m\", 40]]"], "Map.ts:203");
}

// pkgs/modus/src/Map.ts:222
export async function ex_core_5() {
  const live = new globalThis.Map([["a", 1]]);
  const snapshot = Map.from(live);
  live.set("b", 2);
  __check(snapshot.size, ["1"], "Map.ts:222");
}

// pkgs/modus/src/Map.ts:238
export async function ex_core_6() {
  const limits = Map.fromRecord({ free: 3, pro: 50 });
  __check(limits.get("pro"), ["50"], "Map.ts:238");
}

// pkgs/modus/src/Map.ts:254
export async function ex_core_7() {
  __check(Map.toRecord(new globalThis.Map([["a", 1], ["b", 2]])), ["{ a: 1, b: 2 }"], "Map.ts:254");
}

// pkgs/modus/src/Map.ts:296
export async function ex_core_8() {
  const settings = Map.make<string, string | undefined>(["theme", undefined]);
  __check(Map.has(settings, "theme"), ["true"], "Map.ts:296");
  __check(Map.get(settings, "theme"), ["undefined"], "Map.ts:296");
}

// pkgs/modus/src/Map.ts:317
export async function ex_core_9() {
  const cache = Map.make(["home", "<h1>Home</h1>"]);
  __check(Map.getOrElse(cache, "about", () => "<h1>Not found</h1>"), ["\"<h1>Not found</h1>\""], "Map.ts:317");
}

// pkgs/modus/src/Map.ts:331
export async function ex_core_10() {
  const before = new globalThis.Map([["a", 1]]);
  const after = Map.set(before, "b", 2); // a new map: a → 1, b → 2
  __check(Map.set(after, "b", 2) === after, ["true: nothing changed"], "Map.ts:331");
  __check(before.size, ["1"], "Map.ts:331");
}

// pkgs/modus/src/Map.ts:360
export async function ex_core_11() {
  const cart = Map.make(["tea", 1]);
  __check(cart.modify("tea", n => n + 1).get("tea"), ["2"], "Map.ts:360");
  __check(cart.modify("cake", n => n + 1).has("cake"), ["false"], "Map.ts:360");
}

// pkgs/modus/src/Map.ts:381
export async function ex_core_12() {
  const words = ["to", "be", "or", "not", "to", "be"];
  const counts = words.reduce((acc, word) => acc.upsert(word, 1, n => n + 1), Map.empty<string, number>());
  __check(counts.toRecord(), ["{ to: 2, be: 2, or: 1, not: 1 }"], "Map.ts:381");
}

// pkgs/modus/src/Map.ts:401
export async function ex_core_13() {
  __check(Map.make(["apple", 10], ["pear", 5]).map(price => price * 2).toRecord(), ["{ apple: 20, pear: 10 }"], "Map.ts:401");
}

// pkgs/modus/src/Map.ts:419
export async function ex_core_14() {
  const headers = Map.make(["Content-Type", "text/html"], ["content-type", "text/plain"]);
  __check(headers.mapKeys(name => name.toLowerCase()).toRecord(), ["{ \"content-type\": \"text/plain\" }"], "Map.ts:419");
}

// pkgs/modus/src/Map.ts:438
export async function ex_core_15() {
  const scores = Map.make<string, number | null>(["ana", 9], ["bo", null]);
  __check(scores.filter((score): score is number => score !== null).toRecord(), ["{ ana: 9 }"], "Map.ts:438");
}

// pkgs/modus/src/Map.ts:462
export async function ex_core_16() {
  
  const form = Map.make(["age", "42"], ["height", "tall"]);
  __check(form.filterMap(Num.parseInteger).toRecord(), ["{ age: 42 }"], "Map.ts:462");
}

// pkgs/modus/src/Map.ts:481
export async function ex_core_17() {
  const cart = Map.make(["tea", 3], ["cake", 2]);
  __check(cart.reduce(0, (total, quantity) => total + quantity), ["5"], "Map.ts:481");
}

// pkgs/modus/src/Map.ts:500
export async function ex_core_18() {
  const defaults = Map.make(["theme", "light"], ["lang", "en"]);
  __check(defaults.union(Map.make(["theme", "dark"])).toRecord(), ["{ theme: \"dark\", lang: \"en\" }"], "Map.ts:500");
}

// pkgs/modus/src/Map.ts:516
export async function ex_core_19() {
  const prices = Map.make(["tea", 3], ["cake", 4], ["jam", 2]);
  __check(prices.intersection(Map.make(["tea", 1], ["jam", 5])).toRecord(), ["{ tea: 3, jam: 2 }"], "Map.ts:516");
}

// pkgs/modus/src/Map.ts:531
export async function ex_core_20() {
  const all = Map.make(["a", 1], ["b", 2], ["c", 3]);
  __check(all.difference(Map.make(["b", 0])).toRecord(), ["{ a: 1, c: 3 }"], "Map.ts:531");
}

// pkgs/modus/src/Map.ts:547
export async function ex_core_21() {
  const monday = Map.make(["tea", 3], ["cake", 1]);
  const tuesday = Map.make(["tea", 2], ["jam", 4]);
  __check(monday.mergeWith(tuesday, (a, b) => a + b).toRecord(), ["{ tea: 5, cake: 1, jam: 4 }"], "Map.ts:547");
}

// pkgs/modus/src/Set.ts:19
export async function ex_core_22() {
  
  const granted = Set.make("read", "write");
  const effective = granted.add("admin").difference(Set.make("write"));
  
  __check(effective.toArray(), ["[\"read\", \"admin\"]"], "Set.ts:19");
  __check(effective.has("write"), ["false"], "Set.ts:19");
  __check(granted.isSubset(Set.make("read", "write", "admin")), ["true"], "Set.ts:19");
}

// pkgs/modus/src/Set.ts:51
export async function ex_core_23() {
  const names = Set.make("Ada", "Lin")
    .map(name => name.toUpperCase())
    .add("GRACE");
  
  __check(names.toArray(), ["[\"ADA\", \"LIN\", \"GRACE\"]"], "Set.ts:51");
}

// pkgs/modus/src/Set.ts:186
export async function ex_core_24() {
  __check(Set.empty<string>().add("a").toArray(), ["[\"a\"]"], "Set.ts:186");
}

// pkgs/modus/src/Set.ts:197
export async function ex_core_25() {
  __check(Set.make("docs", "api", "docs").toArray(), ["[\"docs\", \"api\"]"], "Set.ts:197");
}

// pkgs/modus/src/Set.ts:213
export async function ex_core_26() {
  const tags = Set.from(["b", "a", "b"]);
  __check(tags.toArray(), ["[\"b\", \"a\"]"], "Set.ts:213");
}

// pkgs/modus/src/Set.ts:252
export async function ex_core_27() {
  const point = { x: 1 };
  const points = Set.make(point);
  __check(Set.has(points, point), ["true"], "Set.ts:252");
  __check(Set.has(points, { x: 1 }), ["false: a different object"], "Set.ts:252");
}

// pkgs/modus/src/Set.ts:268
export async function ex_core_28() {
  const tags = new globalThis.Set(["a"]);
  __check(Set.add(tags, "b"), ["a new Set {\"a\", \"b\"}"], "Set.ts:268");
  __check(Set.add(tags, "a") === tags, ["true"], "Set.ts:268");
}

// pkgs/modus/src/Set.ts:302
export async function ex_core_29() {
  const selected = Set.make("row-1", "row-2");
  __check(selected.toggle("row-2").toggle("row-3").toArray(), ["[\"row-1\", \"row-3\"]"], "Set.ts:302");
}

// pkgs/modus/src/Set.ts:319
export async function ex_core_30() {
  __check(Set.make(1, 2).union(Set.make(2, 3)).toArray(), ["[1, 2, 3]"], "Set.ts:319");
}

// pkgs/modus/src/Set.ts:334
export async function ex_core_31() {
  __check(Set.make(3, 1, 2).intersection(Set.make(1, 3)).toArray(), ["[3, 1]"], "Set.ts:334");
}

// pkgs/modus/src/Set.ts:346
export async function ex_core_32() {
  __check(Set.make(1, 2, 3).difference(Set.make(2)).toArray(), ["[1, 3]"], "Set.ts:346");
}

// pkgs/modus/src/Set.ts:359
export async function ex_core_33() {
  __check(Set.make(1, 2, 3).symmetricDifference(Set.make(3, 4)).toArray(), ["[1, 2, 4]"], "Set.ts:359");
}

// pkgs/modus/src/Set.ts:374
export async function ex_core_34() {
  const required = Set.make("read");
  __check(required.isSubset(Set.make("read", "write")), ["true"], "Set.ts:374");
}

// pkgs/modus/src/Set.ts:390
export async function ex_core_35() {
  const granted = Set.make("read", "write", "admin");
  __check(granted.isSuperset(Set.make("read", "write")), ["true"], "Set.ts:390");
}

// pkgs/modus/src/Set.ts:402
export async function ex_core_36() {
  __check(Set.make("a", "b").isDisjoint(Set.make("c")), ["true"], "Set.ts:402");
}

// pkgs/modus/src/Set.ts:417
export async function ex_core_37() {
  __check(Set.make(1, 2).equals(Set.make(2, 1)), ["true"], "Set.ts:417");
}

// pkgs/modus/src/Set.ts:430
export async function ex_core_38() {
  __check(Set.make("Ada", "ada", "Lin").map(name => name.toLowerCase()).toArray(), ["[\"ada\", \"lin\"]"], "Set.ts:430");
}

// pkgs/modus/src/Set.ts:447
export async function ex_core_39() {
  const roles = Set.make("editor", "viewer");
  const can: Record<string, string[]> = { editor: ["read", "write"], viewer: ["read"] };
  __check(roles.flatMap(role => can[role]).toArray(), ["[\"read\", \"write\"]"], "Set.ts:447");
}

// pkgs/modus/src/Set.ts:467
export async function ex_core_40() {
  __check(Set.make(1, 2, 3, 4).filter(n => n % 2 === 0).toArray(), ["[2, 4]"], "Set.ts:467");
}

// pkgs/modus/src/Set.ts:487
export async function ex_core_41() {
  
  __check(Set.make("1", "x", "01", "2").filterMap(Num.parseInteger).toArray(), ["[1, 2]"], "Set.ts:487");
}

// pkgs/modus/src/Set.ts:501
export async function ex_core_42() {
  __check(Set.make(1, 2, 3).reduce(0, (sum, n) => sum + n), ["6"], "Set.ts:501");
}

// pkgs/modus/src/Tuple.ts:19
export async function ex_core_43() {
  
  const row = Tuple.make("Ada", 36, true);         // [string, number, boolean]
  __check(Tuple.pick(row, [1, 0]), ["[36, \"Ada\"]: [number, string]"], "Tuple.ts:19");
  __check(Tuple.evolve(row, [name => name.toUpperCase()]), ["[\"ADA\", 36, true]"], "Tuple.ts:19");
}

// pkgs/modus/src/Tuple.ts:47
export async function ex_core_44() {
  const job = Tuple.make("resize", 640); // ["resize", 640]: type ["resize", 640]
}

// pkgs/modus/src/Tuple.ts:60
export async function ex_core_45() {
  const parts = "12:30".split(":");
  if (Tuple.isTupleOf(parts, 2)) {
    const [hours, minutes] = parts; // both are string, not string | undefined
  }
}

// pkgs/modus/src/Tuple.ts:76
export async function ex_core_46() {
  const args = ["deploy", "--dry-run"];
  if (Tuple.isTupleOfAtLeast(args, 1)) {
    const command = args[0]; // string
  }
}

// pkgs/modus/src/Tuple.ts:90
export async function ex_core_47() {
  const entry = Tuple.make("theme", "dark");
  __check(Tuple.get(entry, 1), ["\"dark\""], "Tuple.ts:90");
}

// pkgs/modus/src/Tuple.ts:103
export async function ex_core_48() {
  const row = Tuple.make("Ada", 36, "London");
  __check(Tuple.pick(row, [2, 0]), ["[\"London\", \"Ada\"]"], "Tuple.ts:103");
  __check(Tuple.pick(row, [0, 0]), ["[\"Ada\", \"Ada\"]"], "Tuple.ts:103");
}

// pkgs/modus/src/Tuple.ts:118
export async function ex_core_49() {
  const row = Tuple.make("Ada", 36, true);
  __check(Tuple.omit(row, [1]), ["[\"Ada\", true]: [string, boolean]"], "Tuple.ts:118");
}

// pkgs/modus/src/Tuple.ts:133
export async function ex_core_50() {
  __check(Tuple.appendElement(Tuple.make("Ada", 36), true), ["[\"Ada\", 36, true]"], "Tuple.ts:133");
}

// pkgs/modus/src/Tuple.ts:144
export async function ex_core_51() {
  __check(Tuple.appendElements(Tuple.make("Ada"), Tuple.make(36, true)), ["[\"Ada\", 36, true]"], "Tuple.ts:144");
}

// pkgs/modus/src/Tuple.ts:160
export async function ex_core_52() {
  const row = Tuple.make("ada", "36", true);
  __check(Tuple.evolve(row, [name => name.toUpperCase(), age => Number(age)]), ["[\"ADA\", 36, true]"], "Tuple.ts:160");
  __check(Tuple.evolve(row, [undefined, undefined, active => !active]), ["[\"ada\", \"36\", false]"], "Tuple.ts:160");
}

// pkgs/modus/src/Tuple.ts:180
export async function ex_core_53() {
  const pair = Tuple.make("key", 42);
  __check(Tuple.renameIndices(pair, [1, 0]), ["[42, \"key\"]"], "Tuple.ts:180");
}

// pkgs/modus/src/Tuple.ts:199
export async function ex_core_54() {
  __check(Tuple.map(Tuple.make(1, "2", 3n), item => String(item)), ["[\"1\", \"2\", \"3\"]: [string, string, string]"], "Tuple.ts:199");
}

// pkgs/modus/src/Tuple.ts:213
export async function ex_core_55() {
  const line = Tuple.make(" Ada ", 36, " London ");
  __check(Tuple.mapPick(line, [0, 2], text => text.trim()), ["[\"Ada\", 36, \"London\"]"], "Tuple.ts:213");
}

// pkgs/modus/src/Tuple.ts:233
export async function ex_core_56() {
  const row = Tuple.make("id-7", 2, 3);
  __check(Tuple.mapOmit(row, [0], n => n * 10), ["[\"id-7\", 20, 30]"], "Tuple.ts:233");
}

// pkgs/modus/src/Tuple.ts:256
export async function ex_core_57() {
  const sameUser = Tuple.makeEquivalence<[string, number]>([
    (a, b) => a.toLowerCase() === b.toLowerCase(),
    (a, b) => a === b,
  ]);
  __check(sameUser(["Ada", 1], ["ada", 1]), ["true"], "Tuple.ts:256");
}

// pkgs/modus/src/Tuple.ts:275
export async function ex_core_58() {
  const byNameThenNewest = Tuple.makeOrder<[string, number]>([
    (a, b) => a.localeCompare(b),
    (a, b) => b - a,
  ]);
  const rows: [string, number][] = [["b", 1], ["a", 1], ["a", 2]];
  __check(rows.sort(byNameThenNewest), ["[[\"a\", 2], [\"a\", 1], [\"b\", 1]]"], "Tuple.ts:275");
}

// pkgs/modus/src/Tuple.ts:304
export async function ex_core_59() {
  const totals = Tuple.makeCombiner<[number, number]>([
    { combine: (a, b) => a + b },
    { combine: (a, b) => Math.max(a, b) },
  ]);
  __check(totals.combine([2, 7], [3, 5]), ["[5, 7]"], "Tuple.ts:304");
}

// pkgs/modus/src/Tuple.ts:324
export async function ex_core_60() {
  const stats = Tuple.makeReducer<[number, string]>([
    { combine: (a, b) => a + b, initialValue: 0 },
    { combine: (a, b) => a + b, initialValue: "" },
  ]);
  const rows: [number, string][] = [[1, "a"], [2, "b"]];
  __check(rows.reduce(stats.combine, stats.initialValue), ["[3, \"ab\"]"], "Tuple.ts:324");
}

// pkgs/modus/src/Semaphore.ts:19
export async function ex_core_61() {
  
  const downloads = Semaphore.make(4);
  const fetchAll = (urls: string[]) =>
    Promise.all(urls.map(url =>
      Semaphore.withPermits(downloads, 1, () => HttpClient.fetch(url, { as: "bytes" }))));
  // At most 4 requests run at once. Each item is Ok(the fetch's own Result), or
  // Err(Interrupted) if waiting was aborted.
}

// pkgs/modus/src/Semaphore.ts:109
export async function ex_core_62() {
  const writes = Semaphore.make(2);
  __check(Semaphore.available(writes), ["2"], "Semaphore.ts:109");
}

// pkgs/modus/src/Semaphore.ts:144
export async function ex_core_63() {
  const refresh = Semaphore.make(1);
  const permit = Semaphore.tryAcquire(refresh);
  if (permit) {
    try { await reloadDashboard(); } finally { permit.release(); }
  } // otherwise a refresh is already running, so skip this one
}

// pkgs/modus/src/Semaphore.ts:171
export async function ex_core_64() {
  const uploads = Semaphore.make(10); // 10 MB in flight
  const acquired = await Semaphore.acquire(uploads, file.sizeInMb, AbortSignal.timeout(5000));
  if (acquired.isOk()) {
    try { await upload(file); } finally { acquired.value.release(); }
  }
}

// pkgs/modus/src/Semaphore.ts:216
export async function ex_core_65() {
  const db = Semaphore.make(2);
  const saved = await Semaphore.withPermits(db, 1, () => saveInvoice(invoice));
  __check(saved.isOk(), ["true once the write finished"], "Semaphore.ts:216");
}
