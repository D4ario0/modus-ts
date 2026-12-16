# Public API documentation

Write for three decisions: which module, which operation, how to call it.
Keep each answer readable without loading the next level.

## Package and module

- Package overview: `docs/index.mdx` with install line, one short example and a module
  table with one row per module. Put workflows in guides. Check it with `pnpm check:examples`.
- Put the `@module` comment first. The directory uses the first paragraph of
  companion modules and the namespace comment in core's `src/index.ts`.
  Make that paragraph stand alone: name the task and the main operation families.
- Give one short example with a public import. State shared defaults, mutation,
  ordering or callback failure rules once. Aim for 150 words or less before the example.
- Use `@category` on exported operations. Prefer `construction`, `inspection`,
  `updates`, `conversion`, `configuration`, `errors` and `types` where they fit.
  Use task names like `traversal` or `sorting` for domain operations.
  TypeDoc groups by category in source order. Don't copy the export list into prose.
  Use these spellings: `construction` (not constructors, building), `transformation`
  (not transforms), `consumption` (not consuming), `inspection` (not access).
  Types and interfaces need no tag: the generator groups them under Types.
  For modules with more than four exports the generator prints a Group / Operations
  table under the introduction, built from these categories. Name them for the task a reader has.

## Functions and methods

Start with a verb and the observable result. Mention the edge case a caller
would otherwise have to read the implementation to discover. Skip redundant tags.

- `@param name - ...` for units, constraints, defaults or callback semantics.
- `@returns` for absence, ordering, tuple positions or typed failures. Name the
  error and its trigger. A returned `Result` error is not an exception.
- `@throws` for deliberate exceptions. Name the exception and condition. For a
  returned factory, distinguish what throws during definition from what throws later.
- `@example` with a fenced `ts` block for one realistic call and its outcome.
  Define inputs locally. Show failure handling for fallible user input. Reserve
  `getOrThrow()` for known-good literals or examples specifically about throwing.
- Use `{@link name}` in prose to explain when to choose another operation.
  Use `@see` for optional related reading, not essential behavior.
- `@deprecated` names the replacement. Document overloads together where possible.

Aim for 1–3 sentences before tags. Avoid narrating signatures or duplicating examples
for aliases. Check the actual implementation and tests before claiming a guarantee.

## Failure policy

Public functions do not throw for failures that depend on the value you pass.

| Situation | Contract |
|---|---|
| Value-dependent failure (parse, range, capacity, user-supplied scale) | Return `Result<T, E>` |
| The compiler already rejects the call (literal names, argument counts, required placeholders) | Plain value. A violation that gets past a cast is a bug and raises a `Panic` |
| A callback you passed throws | `Panic` |
| A class constructor cannot return a `Result` | Reserve the failure for a bug and raise a `Panic`, or expose a factory that returns `Result` |
| Helpers whose name says they throw (`getOrThrow`, test assertions) | Throw, by design |

Keep plain values when nothing value-dependent can fail. For example, `BigDecimal.add` is total
and `BigDecimal.fromInt(3n)` is plain, while `BigDecimal.round(scale)` returns a `Result`.
Document each `Panic` with `@throws` and each typed failure with `@returns`.

## Verification

Run `pnpm check:examples` for fenced examples in package sources and `docs/*.mdx`.
It type-checks snippets, not their output, and tolerates unresolved input names.
Run `pnpm --filter website build` and inspect the affected API pages for navigation
or rendering changes. Reference modules: `Logger`, `Arr`, `NamedTuple`, `Graph`, `Rational`.
