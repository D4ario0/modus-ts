import { isDeepStrictEqual, inspect } from "node:util";
let ok = 0, unchecked: string[] = [], bad: string[] = [];
(globalThis as any).__check = (actual: unknown, [comment]: [string], where: string) => {
  const c = comment.trim();
  const cands = [c, ...[...c.matchAll(/:\s/g)].reverse().map(m => c.slice(0, m.index))];
  for (const cand of cands) {
    let expected: unknown;
    try { expected = new Function(`return (${cand});`)(); } catch { continue; }
    if (isDeepStrictEqual(actual, expected)) { ok++; return; }
    bad.push(`${where}  expected ${cand}  got ${inspect(actual, { depth: 4 })}`); return;
  }
  unchecked.push(`${where}  // ${c}`);
};
// stubs for placeholder names used in examples
Object.assign(globalThis, { reloadDashboard: async () => {}, upload: async () => {}, file: { sizeInMb: 3 }, saveInvoice: async () => {}, invoice: {} });
for (const path of process.argv.slice(2)) {
  const mod = await import(path);
  for (const [name, fn] of Object.entries(mod)) {
    try { await (fn as () => Promise<void>)(); } catch (e) { bad.push(`${path.split("/").pop()} ${name} THREW ${e}`); }
  }
}
console.log(`matched ${ok}, mismatched ${bad.length}, not literal (skipped) ${unchecked.length}`);
for (const b of bad) console.log("MISMATCH", b);
for (const u of unchecked) console.log("skipped ", u);
