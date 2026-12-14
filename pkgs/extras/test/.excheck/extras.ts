import * as PriorityQueue from "/home/D4ario0/Projects/std/pkgs/extras/src/PriorityQueue.ts";
import * as Graph from "/home/D4ario0/Projects/std/pkgs/extras/src/Graph.ts";
import * as Trie from "/home/D4ario0/Projects/std/pkgs/extras/src/Trie.ts";
import { Num } from "modus.ts";


declare const __check: (actual: unknown, expected: unknown, where: string) => void;
declare const reloadDashboard: () => Promise<void>;
declare const upload: (f: unknown) => Promise<void>;
declare const file: { sizeInMb: number };
declare const saveInvoice: (i: unknown) => Promise<void>;
declare const invoice: unknown;

// pkgs/extras/src/PriorityQueue.ts:23
export async function ex_extras_1() {
  
  type Job = { name: string; priority: number };
  const jobs = PriorityQueue.make<Job>((a, b) => a.priority - b.priority,
    { name: "send email", priority: 2 },
    { name: "charge card", priority: 1 },
  );
  
  const [next, rest] = jobs.insert({ name: "resize image", priority: 3 }).pop()!;
  __check(next.name, ["\"charge card\""], "PriorityQueue.ts:23");
  __check(rest.toArray().map(job => job.name), ["[\"send email\", \"resize image\"]"], "PriorityQueue.ts:23");
  __check(jobs.size, ["2: the original is unchanged"], "PriorityQueue.ts:23");
}

// pkgs/extras/src/PriorityQueue.ts:132
export async function ex_extras_2() {
  const deadlines = PriorityQueue.empty<Date>((a, b) => a.getTime() - b.getTime());
  __check(deadlines.isEmpty(), ["true"], "PriorityQueue.ts:132");
}

// pkgs/extras/src/PriorityQueue.ts:149
export async function ex_extras_3() {
  const largestFirst = PriorityQueue.from([3, 9, 1], (a, b) => b - a);
  __check(largestFirst.peek(), ["9"], "PriorityQueue.ts:149");
}

// pkgs/extras/src/PriorityQueue.ts:175
export async function ex_extras_4() {
  __check(PriorityQueue.make((a: number, b: number) => a - b, 5, 2, 8).peek(), ["2"], "PriorityQueue.ts:175");
}

// pkgs/extras/src/PriorityQueue.ts:186
export async function ex_extras_5() {
  const empty = PriorityQueue.empty<number>((a, b) => a - b);
  const one = PriorityQueue.insert(empty, 3);
  __check([empty.size, one.size], ["[0, 1]"], "PriorityQueue.ts:186");
}

// pkgs/extras/src/PriorityQueue.ts:203
export async function ex_extras_6() {
  let queue = PriorityQueue.make((a: number, b: number) => a - b, 3, 1, 2);
  const taken: number[] = [];
  for (let next = queue.pop(); next; next = queue.pop()) {
    taken.push(next[0]);
    queue = next[1];
  }
  __check(taken, ["[1, 2, 3]"], "PriorityQueue.ts:203");
}

// pkgs/extras/src/PriorityQueue.ts:236
export async function ex_extras_7() {
  const queue = PriorityQueue.make((a: string, b: string) => a.localeCompare(b), "pear", "fig");
  __check(queue.toArray(), ["[\"fig\", \"pear\"]"], "PriorityQueue.ts:236");
}

// pkgs/extras/src/Graph.ts:27
export async function ex_extras_8() {
  
  const roads = Graph.empty<string>(false)
    .addEdge("Lyon", "Paris", 465)
    .andThen(g => g.addEdge("Lyon", "Geneva", 150))
    .andThen(g => g.addEdge("Geneva", "Paris", 540))
    .unwrap();
  
  __check(roads.shortestPath("Geneva", "Paris").unwrap(), ["{ path: [\"Geneva\", \"Paris\"], distance: 540 }"], "Graph.ts:27");
  __check(roads.bfs("Paris"), ["[\"Paris\", \"Lyon\", \"Geneva\"]"], "Graph.ts:27");
}

// pkgs/extras/src/Graph.ts:144
export async function ex_extras_9() {
  const people = Graph.from(["ana", "bo", "cy"], false);
  __check(people.size, ["3"], "Graph.ts:144");
  __check(people.directed, ["false"], "Graph.ts:144");
}

// pkgs/extras/src/Graph.ts:160
export async function ex_extras_10() {
  const tasks = Graph.make("install", "build", "test")
    .addEdge("install", "build")
    .andThen(g => g.addEdge("build", "test"))
    .unwrap();
  __check(tasks.topologicalSort().unwrap(), ["[\"install\", \"build\", \"test\"]"], "Graph.ts:160");
}

// pkgs/extras/src/Graph.ts:175
export async function ex_extras_11() {
  const friends = Graph.empty<string>(false).addEdge("ana", "bo").unwrap();
  __check(friends.toArray(), ["[\"ana\", \"bo\"]"], "Graph.ts:175");
}

// pkgs/extras/src/Graph.ts:203
export async function ex_extras_12() {
  const g = Graph.make("a").addEdge("a", "b", 2).andThen(g => g.addEdge("a", "c", 5)).unwrap();
  __check(Array.from(g.neighbors("a")), ["[[\"b\", 2], [\"c\", 5]]"], "Graph.ts:203");
  __check(Array.from(g.neighbors("b")), ["[]: the graph is directed"], "Graph.ts:203");
}

// pkgs/extras/src/Graph.ts:230
export async function ex_extras_13() {
  const g = Graph.make("a").addEdge("a", "b", 4).unwrap();
  __check(Array.from(g.neighbors("a")), ["[[\"b\", 4]]"], "Graph.ts:230");
  __check(g.addEdge("a", "b", -1).isErr(), ["true: InvalidWeight"], "Graph.ts:230");
}

// pkgs/extras/src/Graph.ts:269
export async function ex_extras_14() {
  const g = Graph.make("a").addEdge("a", "b").andThen(g => g.addEdge("a", "c")).unwrap();
  const smaller = g.removeVertex("b");
  __check(Array.from(smaller.neighbors("a")), ["[[\"c\", 1]]"], "Graph.ts:269");
}

// pkgs/extras/src/Graph.ts:291
export async function ex_extras_15() {
  const g = Graph.make("a")
    .addEdge("a", "b").andThen(g => g.addEdge("a", "c")).andThen(g => g.addEdge("b", "d"))
    .unwrap();
  __check(g.bfs("a"), ["[\"a\", \"b\", \"c\", \"d\"]"], "Graph.ts:291");
  __check(g.bfs("c"), ["[\"c\"]: nothing leaves c"], "Graph.ts:291");
}

// pkgs/extras/src/Graph.ts:319
export async function ex_extras_16() {
  const g = Graph.make("a")
    .addEdge("a", "b").andThen(g => g.addEdge("a", "c")).andThen(g => g.addEdge("b", "d"))
    .unwrap();
  __check(g.dfs("a"), ["[\"a\", \"b\", \"d\", \"c\"]"], "Graph.ts:319");
}

// pkgs/extras/src/Graph.ts:350
export async function ex_extras_17() {
  const g = Graph.make("a")
    .addEdge("a", "b", 1).andThen(g => g.addEdge("b", "c", 1)).andThen(g => g.addEdge("a", "c", 5))
    .unwrap();
  __check(g.shortestPath("a", "c").unwrap(), ["{ path: [\"a\", \"b\", \"c\"], distance: 2 }"], "Graph.ts:350");
  __check(g.shortestPath("c", "a").match({ ok: () => "found", err: e => e.code }), ["\"Unreachable\": edges point one way"], "Graph.ts:350");
}

// pkgs/extras/src/Graph.ts:404
export async function ex_extras_18() {
  const steps = Graph.make("migrate", "seed", "serve")
    .addEdge("migrate", "seed").andThen(g => g.addEdge("seed", "serve"))
    .unwrap();
  __check(steps.topologicalSort().unwrap(), ["[\"migrate\", \"seed\", \"serve\"]"], "Graph.ts:404");
  const looped = steps.addEdge("serve", "migrate").unwrap();
  __check(looped.topologicalSort().match({ ok: () => "sorted", err: e => e.code }), ["\"Cycle\""], "Graph.ts:404");
}

// pkgs/extras/src/Trie.ts:23
export async function ex_extras_19() {
  
  const routes = Trie.make(["/", "home"], ["/users/", "users"], ["/users/me", "profile"]);
  
  __check(routes.longestPrefixOf("/users/42"), ["[\"/users/\", \"users\"]"], "Trie.ts:23");
  __check(routes.longestPrefixOf("/about"), ["[\"/\", \"home\"]"], "Trie.ts:23");
  __check(Array.from(routes.keysWithPrefix("/users")), ["[\"/users/\", \"/users/me\"]"], "Trie.ts:23");
}

// pkgs/extras/src/Trie.ts:183
export async function ex_extras_20() {
  const words = Trie.empty<number>().insert("tea", 1);
  __check(words.get("tea"), ["1"], "Trie.ts:183");
}

// pkgs/extras/src/Trie.ts:196
export async function ex_extras_21() {
  const commands = Trie.from(Object.entries({ build: 1, bundle: 2, test: 3 }));
  __check(Array.from(commands.keysWithPrefix("bu")), ["[\"build\", \"bundle\"]"], "Trie.ts:196");
}

// pkgs/extras/src/Trie.ts:208
export async function ex_extras_22() {
  const t = Trie.make(["car", 1], ["cart", 2], ["cat", 3]);
  __check(t.size, ["3"], "Trie.ts:208");
}

// pkgs/extras/src/Trie.ts:245
export async function ex_extras_23() {
  const t = Trie.make(["cart", 2]);
  __check(t.get("cart"), ["2"], "Trie.ts:245");
  __check(t.get("car"), ["undefined: only a prefix of \"cart\""], "Trie.ts:245");
}

// pkgs/extras/src/Trie.ts:279
export async function ex_extras_24() {
  const t = Trie.make(["", "fallback"], ["car", 1], ["cart", 2]);
  __check(t.longestPrefixOf("cartoon"), ["[\"cart\", 2]"], "Trie.ts:279");
  __check(t.longestPrefixOf("cargo"), ["[\"car\", 1]"], "Trie.ts:279");
  __check(t.longestPrefixOf("dog"), ["[\"\", \"fallback\"]"], "Trie.ts:279");
}

// pkgs/extras/src/Trie.ts:329
export async function ex_extras_25() {
  const before = Trie.make(["a", 1]);
  const after = Trie.insert(before, "ab", 2);
  __check([before.size, after.size], ["[1, 2]"], "Trie.ts:329");
}

// pkgs/extras/src/Trie.ts:352
export async function ex_extras_26() {
  const t = Trie.make(["car", 1], ["cart", 2]);
  __check(Array.from(t.remove("car").keys()), ["[\"cart\"]"], "Trie.ts:352");
}

// pkgs/extras/src/Trie.ts:383
export async function ex_extras_27() {
  const hits = Trie.make(["/home", 1]);
  __check(hits.modify("/home", n => n + 1).get("/home"), ["2"], "Trie.ts:383");
}

// pkgs/extras/src/Trie.ts:422
export async function ex_extras_28() {
  const t = Trie.make(["car", 1], ["cart", 2], ["cat", 3]);
  __check(Array.from(t.entriesWithPrefix("car")), ["[[\"car\", 1], [\"cart\", 2]]"], "Trie.ts:422");
}

// pkgs/extras/src/Trie.ts:441
export async function ex_extras_29() {
  const words = Trie.make(["tea", 1], ["team", 2], ["tear", 3], ["ten", 4]);
  __check(Array.from(words.keysWithPrefix("tea")), ["[\"tea\", \"team\", \"tear\"]"], "Trie.ts:441");
}

// pkgs/extras/src/Trie.ts:485
export async function ex_extras_30() {
  __check(Trie.make(["a", 1], ["b", 2]).reduce(0, (sum, n) => sum + n), ["3"], "Trie.ts:485");
}

// pkgs/extras/src/Trie.ts:500
export async function ex_extras_31() {
  __check(Trie.make(["a", 1], ["b", 2]).map(n => n * 10).toEntries(), ["[[\"a\", 10], [\"b\", 20]]"], "Trie.ts:500");
}

// pkgs/extras/src/Trie.ts:514
export async function ex_extras_32() {
  const t = Trie.make(["draft/a", false], ["post/b", true]);
  __check(Array.from(t.filter(published => published).keys()), ["[\"post/b\"]"], "Trie.ts:514");
}

// pkgs/extras/src/Trie.ts:531
export async function ex_extras_33() {
  
  const raw = Trie.make(["age", "42"], ["height", "tall"]);
  __check(raw.filterMap(Num.parseInteger).toEntries(), ["[[\"age\", 42]]"], "Trie.ts:531");
}

// pkgs/extras/src/Trie.ts:550
export async function ex_extras_34() {
  __check(Trie.make(["a", undefined], ["b", null]).compact().toEntries(), ["[[\"b\", null]]"], "Trie.ts:550");
}
