---
title: Dates and time zones
description: Parse dates and times with typed errors, show one moment in several cities, schedule a local time and handle daylight-saving changes.
---

Use these recipes when you need to read dates from text, convert between time zones or pin a local time to a real moment. Everything comes from the core package:

```ts
import { DateTime, Result, Temporal } from "modus.ts";
```

Modus does not wrap date arithmetic. `Temporal` is the standard [Temporal API](https://tc39.es/proposal-temporal/docs/), re-exported from a vendored copy of `temporal-polyfill` without touching the global object. `DateTime` adds parsers that return a `Result` instead of throwing: `parseDate`, `parseTime`, `parseDateTime`, `parseZonedDateTime`, `parseInstant` and `parseDuration`. Once you have a Temporal value, use its own methods.

Two ideas keep time handling straight:

- An instant is one moment everywhere, such as a launch at 16:00 UTC (`Temporal.Instant`).
- A local date and time is what a wall clock shows, such as 9:00 on 14 March (`Temporal.PlainDateTime`). It only becomes a moment once you say which wall.

## Parse a date from user input

```ts
const due = DateTime.parseDate("2024-02-29");
// Result<Temporal.PlainDate, DateTime.DateError>

if (due.ok) due.value.add({ days: 1 }).toString(); // "2024-03-01"

DateTime.parseDate("2024-02-30").ok; // false
```

Each parser has its own error class (`DateTime.DateError`, `DateTime.TimeError`, `DateTime.InstantError` and so on), with the original `input` and the underlying `cause`.

## Show one moment in several cities

A launch happens at 16:00 UTC on 15 June 2025. What do the clocks in three offices show?

```ts
const offices = DateTime.parseInstant("2025-06-15T16:00:00Z").map(launch => ({
  tokyo: launch.toZonedDateTimeISO("Asia/Tokyo").toPlainDateTime().toString(),
  paris: launch.toZonedDateTimeISO("Europe/Paris").toPlainDateTime().toString(),
  mexicoCity: launch.toZonedDateTimeISO("America/Mexico_City").toPlainDateTime().toString(),
}));
// Ok({
//   tokyo:      "2025-06-16T01:00:00",
//   paris:      "2025-06-15T18:00:00",
//   mexicoCity: "2025-06-15T10:00:00",
// })
```

In Tokyo the launch already falls on the next day. Call `.toPlainDate()` on the zoned value when the calendar date is all you need.

`toZonedDateTimeISO` throws a `RangeError` for an unknown zone name. If the zone comes from user input, wrap the call in `Result.try`.

## Schedule a meeting in local time

The Mexico City team meets at 9:00 local time. Where does that land in Paris and Tokyo? Parse the local values, pin them to Mexico City, then read the same moment in the other zones:

```ts
const call = Result.gen(function* () {
  const day = yield* DateTime.parseDate("2025-03-14");
  const time = yield* DateTime.parseTime("09:00");
  const meeting = yield* Result.try(() => day.toZonedDateTime({ timeZone: "America/Mexico_City", plainTime: time }));

  return {
    utc: meeting.toInstant().toString(),
    paris: meeting.withTimeZone("Europe/Paris").toPlainDateTime().toString(),
    tokyo: meeting.withTimeZone("Asia/Tokyo").toPlainDateTime().toString(),
  };
});
// Ok({
//   utc:   "2025-03-14T15:00:00Z",
//   paris: "2025-03-14T16:00:00",
//   tokyo: "2025-03-15T00:00:00",   (midnight, the next day)
// })
```

## Handle daylight-saving changes

Paris moves its clocks twice a year:

- On 30 March 2025 clocks jump from 02:00 to 03:00, so 02:30 never happens.
- On 26 October 2025 clocks fall back from 03:00 to 02:00, so 02:30 happens twice.

By default Temporal picks an answer: it moves a missing time forward and takes the first of two repeated times. When a guess could cause harm, such as for a billing cut-off, pass `disambiguation: "reject"`. Temporal then throws, and `Result.try` turns that into an error value:

```ts
const reminder = Result.gen(function* () {
  const local = yield* DateTime.parseDateTime("2025-10-26T02:30");
  return yield* Result.try(() => local.toZonedDateTime("Europe/Paris", { disambiguation: "reject" }));
});

reminder.ok; // false: 02:30 happens twice that night
```

Once you know which occurrence you mean, ask for it:

```ts
const local = DateTime.parseDateTime("2025-10-26T02:30").getOrThrow();

local.toZonedDateTime("Europe/Paris", { disambiguation: "earlier" }).toInstant().toString(); // "2025-10-26T00:30:00Z"
local.toZonedDateTime("Europe/Paris", { disambiguation: "later" }).toInstant().toString();   // "2025-10-26T01:30:00Z"
```

Always pass an IANA zone name such as `"America/Mexico_City"` rather than a fixed offset like `"-06:00"`. Zone rules change (Mexico dropped daylight saving time in 2022), and the zone database tracks those changes for you.

## Which call do I need?

| You have | You want | Use |
| --- | --- | --- |
| ISO text | A typed value or an error | `DateTime.parseDate`, `parseTime`, `parseDateTime`, `parseZonedDateTime`, `parseInstant`, `parseDuration` |
| Milliseconds since 1970 | A moment | `Temporal.Instant.fromEpochMilliseconds(ms)` |
| A moment | The wall clock in one city | `instant.toZonedDateTimeISO(zone)` |
| A date and a time | A moment in one city | `date.toZonedDateTime({ timeZone, plainTime })` |
| A local date-time | A moment in one city | `dateTime.toZonedDateTime(zone, { disambiguation })` |
| A zoned value | The same moment in another city | `zoned.withTimeZone(zone)` |

For time-driven work rather than date values, see the `Clock` (system and manual time), `Cron` (calendar recurrence), `Alarm` (one-shot timers) and `Schedule` (retry policies) modules in the core package.
