# @modus.ts/log

Structured logging for browsers and Node. Install with `pnpm add modus.ts @modus.ts/log`; it targets `modus.ts` 0.2.

```ts
import { Logger, Sink, Formatter, Filter } from "@modus.ts/log";

const warnings = Sink.memory();
const app = Logger.create({
  category: ["billing"],
  minimumLevel: "Info",
  sinks: [
    Sink.console({ formatter: Formatter.pretty() }),
    Sink.filter(warnings, Filter.level("Warn")),
  ],
});

const request = app.child("invoices").with({ requestId: "r1" });
request.info("invoice saved", { rows: 4 });
request.warn("retry scheduled", { delayMs: 500 });

warnings.records.length;      // 1
warnings.records[0].category; // ["billing", "invoices"]
```

## How a message reaches a destination

1. `Logger.create` checks the minimum level, which defaults to `Info`. Use
   `request.isEnabled("Debug")` before computing expensive diagnostics.
2. The logger builds one `LogRecord` with the timestamp, severity, message,
   category path, annotations and optional cause. Fields on a call override
   fields bound by `with`. Messages and nested objects remain references.
3. The logger's optional `filter` runs once. Each **sink** then receives the
   same record in order. A sink writes or stores a record. Wrap a destination
   with `Sink.filter` to limit just that destination.
4. A **formatter** turns a record into a value a sink can write. Choose
   `Formatter.json`, `Formatter.structured`, `Formatter.logFmt`, `Formatter.simple`
   or `Formatter.pretty()`. Formatters do not redact secrets.

Omit destinations for pretty console output. Pass `sinks: []` for silence.
Children inherit the parent's configuration. No global setup is required.

## Custom output

```ts
import { Filter, Formatter, Logger, Sink } from "@modus.ts/log";

const lines: string[] = [];
const dbErrors = Filter.all(Filter.category("app", "db"), Filter.level("Error"));
const output = Sink.write(Formatter.json, line => lines.push(line));
const app = Logger.create({ category: ["app"], sinks: [Sink.filter(output, dbErrors)] });
app.child("db").child("query").error("timeout");
```

Category filters match whole segments and descendants. You can also pass
a predicate such as `record => record.annotations.audit === true`. A synchronous
callback that throws stops delivery and raises a `Panic`.

Use synchronous sinks for immediate writes. For asynchronous delivery, create
`Sink.batched(Formatter.json, { window: 1000, flush: sendLines })`. The callback
receives an array and can return a `Result` or a promise of one. Await
`sink.close()` at shutdown and check its result. The first failed delivery
stops later batches. Memory sinks retain all records until you clear their array.

## Migrating from core

Import `Logger` and `LogLevel` from `@modus.ts/log`. Each module also has a
subpath, for example `import * as Sink from "@modus.ts/log/Sink"`.

| Previous API | Current API |
| --- | --- |
| `Logger.create({ logger: Logger.consoleJson })` | `Logger.create({ sinks: [Sink.console({ formatter: Formatter.json })] })` |
| `Logger.formatJson.log(event)` | `Formatter.json(event)` |
| `Logger.combine(a, b)` | `Sink.combine(a, b)` or `sinks: [a, b]` |
| `Logger.batched(Logger.formatJson, options)` | `Sink.batched(Formatter.json, options)` |
| `app.child({ requestId })` | `app.with({ requestId })` |
| `Logger.toFile(Logger.formatJson, path)` | [`toFile(path)` from `@modus.ts/platform-node/Logger`](../platform-node/README.md#logging) |

For direct CLI output, groups and timers, use `import * as Console from "modus.ts/console"`.
