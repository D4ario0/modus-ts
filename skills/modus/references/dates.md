# Dates, times and durations

`Date`, `Time`, `DateTime` and `Instant` wrap Temporal: native when the host has it, otherwise a
bundled polyfill that never touches globals. Values are immutable `PlainDate`, `PlainTime`,
`PlainDateTime` and `Instant` objects. Import `Temporal` from `modus` for constructors and `instanceof`.

Two ideas to keep apart:

- **Instant**: a moment, the same everywhere (`2025-06-15T16:00:00Z`).
- **Local date/time**: a wall-clock reading. It only becomes a moment once you name an IANA zone.

Always import `Date` under another name so the global `Date` stays usable:

```ts
import { Date as CalendarDate, DateTime, Instant, Result, Time } from "modus";

const call = Result.gen(function* () {
  const day = yield* CalendarDate.parse("2025-03-14");
  const clock = yield* Time.parse("09:00");
  const local = DateTime.combine(day, clock);                         // cannot fail: plain value
  const instant = yield* DateTime.toInstant(local, "America/Mexico_City");
  const paris = yield* DateTime.fromInstant(instant, "Europe/Paris");
  return Result.ok({ utc: instant.toString(), paris: paris.toString() });
});
```

Parsing, `toInstant`, `fromInstant` and anything taking a zone name return Results (an unknown zone
is an error). `DateTime.combine`, `DateTime.toDate` and `DateTime.toTime` return values directly.

## Which function

| You have | You want | Use |
|---|---|---|
| Epoch milliseconds | A moment | `Instant.fromEpochMilliseconds(ms)` (inject the clock; don't call `Date.now()` deep inside logic) |
| A moment | ISO text for a zone | `Instant.format(v, { timeZone, smallestUnit: "second" })`; no `timeZone` writes UTC |
| A moment | The calendar date in a zone | `Instant.toDate(v, zone)` or `CalendarDate.fromInstant` |
| A moment | Wall-clock time in a zone | `DateTime.fromInstant(v, zone)` |
| A date and a time | One local value | `DateTime.combine(date, time)` |
| A local value and a zone | A moment | `DateTime.toInstant(local, zone, opts?)` |
| A local value and a zone | A zoned value | `DateTime.toZoned(local, zone, opts?)` |
| A timestamp with `Z` or an offset | Its local reading in a zone | `DateTime.fromInstant(timestamp, zone)`; `DateTime.parse` only reads zone-less local text |

## Daylight saving

Local times can be skipped (spring forward) or repeated (fall back). Temporal guesses by default.
When a guess could cause harm (alarms, billing cut-offs), pass `{ disambiguation: "reject" }` to
`toInstant`/`toZoned` to get an error, or `"earlier"` / `"later"` to pick explicitly. Use IANA names
like `"Europe/Paris"`, never fixed offsets like `"+02:00"`.

## Duration

Fixed elapsed time stored as bigint nanoseconds. A day is always 24 hours; use calendar arithmetic
on dates for months, years, or "same local time tomorrow" across DST.

```ts
import { Duration } from "modus";

const wait = Duration.add(Duration.minutes(1), Duration.seconds(30));
Duration.format(wait);    // "1m 30s"
Duration.toMillis(wait);  // 90000, e.g. for HttpClient's timeoutMs or Cache ttl
Duration.toSeconds(wait); // 90, e.g. for a cookie maxAge
Duration.parse("-1.5 seconds"); // Result
Duration.make(count, "ms");     // Result, for dynamic input
```

- Unit constructors (`nanos` … `weeks`) take safe integers or bigints and **panic** on invalid numbers; use `Duration.make` or `Duration.parse` for untrusted input.
- Multiplication and division take integer factors and return a `Result`. Fractional nanoseconds are rejected.
- `toNanos` is exact; other numeric conversions can round. `toTemporal`/`fromTemporal` convert to clock-only Temporal durations (`fromTemporal` rejects months and years).

Full API: `https://d4ario0.github.io/modus-ts/api/{date,time,datetime,instant,duration}.md`.
