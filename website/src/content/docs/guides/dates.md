---
title: Dates and time zones
description: Show one moment in several cities, schedule a local time, and handle daylight-saving changes.
---

Time handling gets easier once you separate two ideas:

- **An instant** is a moment that happens at the same time everywhere, such as a product launch at 16:00 UTC.
- **A local date and time** is what a clock on the wall shows, such as "9:00 on 14 March". It only becomes a moment once you say *which* wall: Tokyo, Paris or Mexico City.

Modus has one module for each piece. [Instant](/api/instant/) holds moments. [Date](/api/date/), [Time](/api/time/) and [DateTime](/api/datetime/) hold local values. All four are built on [Temporal](https://tc39.es/proposal-temporal/docs/). Modus uses the native implementation when the runtime has one and a bundled polyfill otherwise, and never modifies the global object.

## Show one moment in several cities

A launch is scheduled for 16:00 UTC on 15 June 2025. Here is what the clocks in three offices show at that moment:

```ts
import { Instant } from "modus-ts";

const launch = Instant.fromEpochMilliseconds(Date.UTC(2025, 5, 15, 16, 0)).unwrap();

Instant.format(launch, { timeZone: "Asia/Tokyo", smallestUnit: "minute" });
// Ok("2025-06-16T01:00+09:00")
Instant.format(launch, { timeZone: "Europe/Paris", smallestUnit: "minute" });
// Ok("2025-06-15T18:00+02:00")
Instant.format(launch, { timeZone: "America/Mexico_City", smallestUnit: "minute" });
// Ok("2025-06-15T10:00-06:00")
```

The moment is the same, but in Tokyo it already falls on the next day. When the calendar date is all you need, ask for it directly:

```ts
Instant.toDate(launch, "Asia/Tokyo").unwrap().toString();   // "2025-06-16"
Instant.toDate(launch, "Europe/Paris").unwrap().toString(); // "2025-06-15"
```

Without a `timeZone`, `Instant.format` writes UTC: `"2025-06-15T16:00:00Z"`.

## Schedule a meeting in local time

The Mexico City team holds its weekly call at 9:00 local time. Where does that land for colleagues in Paris and Tokyo? Build the local time, pin it to Mexico City to get an instant, then read that instant on the other clocks:

```ts
import { Date as CalendarDate, DateTime, Result, Time } from "modus-ts";

const call = Result.gen(function* () {
  const day = yield* CalendarDate.parse("2025-03-14");
  const clock = yield* Time.parse("09:00");
  const local = DateTime.combine(day, clock);

  const instant = yield* DateTime.toInstant(local, "America/Mexico_City");
  const paris = yield* DateTime.fromInstant(instant, "Europe/Paris");
  const tokyo = yield* DateTime.fromInstant(instant, "Asia/Tokyo");

  return Result.ok({ utc: instant.toString(), paris: paris.toString(), tokyo: tokyo.toString() });
});

call.unwrap();
// {
//   utc:   "2025-03-14T15:00:00Z",
//   paris: "2025-03-14T16:00:00",
//   tokyo: "2025-03-15T00:00:00",   (midnight, the next day)
// }
```

Import `Date` under another name, such as `CalendarDate`, so it doesn't shadow JavaScript's global `Date`.

Parsing can fail, and so can `toInstant` and `fromInstant` (for example, given an unknown time zone), so those calls return Results. `DateTime.combine`, `DateTime.toDate` and `DateTime.toTime` cannot fail and return Temporal values directly.

## Handle daylight-saving changes

Paris moves its clocks twice a year, which makes some local times tricky:

- On **30 March 2025** clocks jump from 02:00 to 03:00, so **02:30 never happens**.
- On **26 October 2025** clocks fall back from 03:00 to 02:00, so **02:30 happens twice**.

By default, Temporal quietly picks an answer: it moves a missing time forward and takes the first of two repeated times. When a guess could cause harm, such as for an alarm or a billing cut-off, pass `disambiguation: "reject"` to get an error instead:

```ts
import { DateTime, Result } from "modus-ts";

const reminder = Result.gen(function* () {
  const local = yield* DateTime.parse("2025-10-26T02:30");
  const instant = yield* DateTime.toInstant(local, "Europe/Paris", {
    disambiguation: "reject",
  });
  return Result.ok(instant);
});

reminder.isErr(); // true: 02:30 happens twice that night
```

Once you know which occurrence you mean, ask for it explicitly:

```ts
const local = DateTime.parse("2025-10-26T02:30").unwrap();

DateTime.toInstant(local, "Europe/Paris", { disambiguation: "earlier" }); // Ok(2025-10-26T00:30:00Z)
DateTime.toInstant(local, "Europe/Paris", { disambiguation: "later" });   // Ok(2025-10-26T01:30:00Z)
```

Not every zone has these changes. Mexico City abolished daylight saving time in 2022, so every local time there maps to exactly one instant. Don't rely on that in your code, though: always pass an IANA zone name such as `"America/Mexico_City"` instead of a fixed offset like `"-06:00"`. Time zone rules change, and the zone database keeps track of those changes for you.

## Which function do I need?

| You have | You want | Use |
| --- | --- | --- |
| Milliseconds since 1970 | A moment | [Instant.fromEpochMilliseconds](/api/instant/#fromepochmilliseconds) |
| A moment | A timestamp for one city | [Instant.format](/api/instant/#format) with `timeZone` |
| A moment | The calendar date in one city | [Instant.toDate](/api/instant/#todate) or [Date.fromInstant](/api/date/#frominstant) |
| A moment | The wall-clock time in one city | [DateTime.fromInstant](/api/datetime/#frominstant) |
| A date and a time | One local value | [DateTime.combine](/api/datetime/#combine) |
| A local value and a city | A moment | [DateTime.toInstant](/api/datetime/#toinstant) |
| A local value and a city | A value that keeps its zone | [DateTime.toZoned](/api/datetime/#tozoned) |
