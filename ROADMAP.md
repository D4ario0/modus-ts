# Roadmap

## Tree-shaking

Goal: importing one export from any package pulls in only that export and what it calls.

### Done

- `"sideEffects": false` in every package. `pnpm check:treeshake` bundles a bare import of every subpath export and fails if anything survives.
- `/* @__PURE__ */` on module-level code in every package except `@pki`:
  - `class X extends /* @__PURE__ */ TaggedError("...")`.
  - Calls such as `Object.freeze`, `Symbol()`, `Symbol.for`, `new TextEncoder()`, `new RegExp()`, and the local factories `hasher`, `ordered`, `comparison`, `cbc`, `reader`, `parser`, `make` and `sleeper`.
  - Module-level property reads (`Panic.is`, `defaults.log`, `Graph[adjacency]`) wrapped as `/* @__PURE__ */ (() => x.y)()`. esbuild treats a bare property read as a possible getter call.
  - Lookup tables built by top-level loops (Base45, Xml, duration units) moved into pure IIFEs.
- With `sideEffects` ignored and annotations honored, a bare `import "modus.ts/Result"` went from 8.6 kB (minified) to 0 bytes. Most core subpaths now bundle to nothing.

### Next

- `@pki`: apply the same annotations once the in-flight Pkcs12/X509 work lands. Biggest known cost: the `internal/tripleDes.ts` tables (`sp`, `inverse`), built at load, about 41 kB retained from the `@pki` root.
- Classes with imported computed keys (`[Equal.symbol]`, `[Hash.symbol]`): esbuild 0.25 can't prove the key is side-effect free, so it keeps the class and everything its methods reference. Rollup 4 drops them. Affected: `Data.Class`, Cron `Calendar`, `ImmutableArray`/`ImmutableMap`/`ImmutableSet`, `Graph`, `Trie`, `PriorityQueue`. The `@data-structures` root still retains about 13 kB under esbuild. Options: report upstream, or install the symbol methods inside a pure IIFE.
- Honesty check in CI. `check:treeshake` trusts `sideEffects`, so a real top-level side effect slips through. Add a second pass that copies sources without `sideEffects`, bundles each export with annotations honored, and fails on any statement other than an external `import`. Keep an allowlist for the computed-key classes above.
- Lint rule: new module-level calls or property reads need `/* @__PURE__ */` or an IIFE. Without it the gains regress silently.
- Method-level shaking of `Result`. `Result`, `AsyncResult` and `ResultFactory` are classes, so using one method keeps all of them (about 2k lines in `internal/result.ts`). Options: split rarely used parts (generators, retry, serialization) into standalone functions, or move to a pipeable function API (breaking change).
- Size budgets per export (for example, `import { Result } from "modus.ts"` under N kB), measured with both esbuild and Rollup.
