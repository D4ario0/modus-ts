# Finding code

- `modus.ts` → `pkgs/core/`. Core modules usually live in `src/<Module>/<Module>.ts`, with docs in the adjacent `index.mdx` and tests in `test/` (e.g. `test/result.test.ts`).
- `@modus.ts/<name>` → `pkgs/@<name>/`. Exceptions: `node` and `browser` live in `pkgs/@platform-node/` and `pkgs/@platform-browser/`.
- For a subpath import, look up `./<Module>` in that package's `package.json` exports. For a root import, follow `src/index.ts`.
- Website: read `website/AGENTS.md` first. Docs live in `website/src/content/docs/`. The Modus agent skill lives in `skills/modus/`.

# Public API documentation

Read [CONVENTIONS.md](./CONVENTIONS.md) before writing public API comments or module overviews.

# Keep context small

Start with the target module and its test. If the path is unclear, list filenames before searching contents. Scope searches to one package and file type, e.g. `rg -n -F 'symbol' pkgs/@http/src -g '*.ts'`. Read matching line ranges. Expand to other packages only when tracing consumers or shared behavior.

# Result pattern

Return `Result<Value, Err>` for expected failures instead of throwing. Use `Result.try(() => ...)` around code that can throw. In `Result.gen`, `yield*` unwraps success or stops at the first failure. Use `async function*` for `AsyncResult`.

```ts
import { Result } from "modus.ts";

function positive(n: number): Result<number, "NotPositive"> {
  return n > 0 ? Result.ok(n) : Result.error("NotPositive");
}

const area = Result.gen(function* () {
  const width = yield* positive(4);
  const height = yield* positive(0);
  return width * height;
});

const { ok, value, error } = area;
if (ok) console.log(value);
else console.warn(error); // "NotPositive"
```

Public types: `pkgs/core/src/Result/Result.ts`. Factories, instance methods and generators: `pkgs/core/src/internal/result.ts`.
