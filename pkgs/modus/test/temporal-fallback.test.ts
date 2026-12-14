import assert from "node:assert/strict";
import { test } from "node:test";

// Node runs this file in its own process. Load the modules only after hiding Temporal.
test("the fallback works without installing a global Temporal", async () => {
  const native = Object.getOwnPropertyDescriptor(globalThis, "Temporal");
  try {
    Reflect.deleteProperty(globalThis, "Temporal");
    const date = await import("modus.ts/date");
    const time = await import("modus.ts/time");
    const dt = await import("modus.ts/datetime");
    const { Duration, Instant, Temporal } = await import("modus.ts");
    const span = Duration.toTemporal(Duration.nanos(-1000000001n)).unwrap();
    assert.equal(Duration.toNanos(Duration.fromTemporal(span).unwrap()), -1000000001n);
    const v = Instant.fromEpochMilliseconds(0).unwrap();
    assert.ok(v instanceof Temporal.Instant);
    assert.ok(Instant.toDate(v, "UTC").unwrap() instanceof Temporal.PlainDate);
    assert.equal(Instant.format(v, { timeZone: "America/Guayaquil", smallestUnit: "second" }).unwrap(),
      "1969-12-31T19:00:00-05:00");
    const local = dt.combine(date.parse("2024-02-29").unwrap(), time.parse("21:00").unwrap());
    assert.equal(dt.toInstant(local, "America/Guayaquil").unwrap().toString(), "2024-03-01T02:00:00Z");
    assert.equal("Temporal" in globalThis, false);
  } finally {
    if (native) Object.defineProperty(globalThis, "Temporal", native);
  }
});
