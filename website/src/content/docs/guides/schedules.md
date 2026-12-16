---
title: Running work on a schedule
description: Compute recurring times with Cron and fire them with Alarm.
---

`Cron` answers "when is the next time?", and `Alarm` holds one pending instant and calls your handler when it arrives. Together they run recurring work without a job framework.

```sh
npm install modus.ts
```

## Run on a cron expression

The alarm clears its slot before delivery, so the handler can set the next occurrence itself:

```ts
import { Alarm, Cron } from "modus.ts";

const weekdays = Cron.parse("0 9 * * 1-5").getOrThrow();

const alarm = Alarm.make(async at => {
  console.log("Sending the daily digest", at.toString());
  const next = Cron.next(weekdays, at);
  if (next.ok) await alarm.set(next.value);
});

const first = Cron.next(weekdays);
if (first.ok) await alarm.set(first.value);
```

`Cron.parse` returns a `Cron.ParseError` for a bad expression, and `Cron.next` can fail when no occurrence exists.

## One slot, replace or cancel

Setting the alarm again replaces the previous deadline. `alarm.get()` returns the pending instant and `alarm.delete()` cancels it. A handler that throws is recorded in `alarm.lastError()` and passed to the optional `onError` callback.

## Hosts with their own alarms

On platforms that own storage and delivery, such as Durable Objects, adapt the host's single slot with `Alarm.fromBackend` and register your handler with the host. Modus starts no local timers in that case.

For retry delays rather than calendar times, see `Schedule` in the [HTTP recipe](/guides/http/).
