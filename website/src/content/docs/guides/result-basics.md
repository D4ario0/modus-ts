---
title: Result basics
description: Build a quantity form with better-result. Create Results, chain validation steps, and turn each outcome into a message.
---

A shopper types a quantity into a form. Both `"2"` and `"two"` are normal things to type, so the code reading the field has to report either outcome to its caller.

A return type of `number` hides the failure: the caller can't tell from the signature what happens with `"two"`. A return type of `Result<number, Num.ParseError>` shows both outcomes, and each call returns exactly one of them.

This page builds the quantity field step by step. Modus re-exports `Result` from [better-result](https://github.com/dmmulroy/better-result), so import it from `modus-ts` with everything else. There's nothing extra to install.

## Read a Result

Start with a parser that already returns a Result. Each example builds on the previous one, so keep the earlier code around if you are following along.

```ts
import { Num, Result } from "modus-ts";

function describeInput(text: string) {
  const parsed = Num.parseInteger(text);
  if (parsed.isOk()) {
    return `You entered ${parsed.value}`;
  }
  return parsed.error.message;
}

describeInput("2");   // "You entered 2"
describeInput("two"); // The parser's error message
```

In `Result<T, E>`, `T` is the value inside an `Ok` (here, a number) and `E` is the error inside an `Err` (here, a `Num.ParseError`). TypeScript lets you read `value` only after `isOk()`. Because that branch returns, TypeScript knows that only the error case is left below it.

## Create a Result

Now try `describeInput("0")`. Zero is a valid integer, but nobody can order zero items. That rule belongs to the shop, not to number parsing, so give it its own function:

```ts
function requirePositive(count: number): Result<number, "nonpositive"> {
  if (count <= 0) return Result.err("nonpositive");
  return Result.ok(count);
}
```

`Result.ok` wraps the accepted number, and `Result.err` wraps the reason for rejecting it. A string literal is enough for a simple rule like this. Use a [tagged error](/guides/results/#yield-your-own-errors) when the caller also needs details, such as the rejected number.

## Combine two steps

`andThen` takes the number from an `Ok` and passes it to the next function that returns a Result. If parsing already failed, `andThen` skips that function and passes the error along.

```ts
function readQuantity(text: string) {
  return Num.parseInteger(text).andThen(requirePositive);
}
// Result<number, Num.ParseError | "nonpositive">
```

| Input | After parsing | After validation |
| --- | --- | --- |
| `"2"` | `Ok(2)` | `Ok(2)` |
| `"0"` | `Ok(0)` | `Err("nonpositive")` |
| `"two"` | `Err(Num.ParseError)` | Skipped, same error |

The return type lists both failures, so the form can give different advice for each.

## Display the outcome

Each item costs $5. Use `map` for the multiplication, because multiplying cannot fail. Like `andThen`, `map` skips its callback when there is an error. Finally, `match` turns either outcome into the text the form displays.

```ts
function orderSummary(text: string) {
  const total = readQuantity(text).map(count => count * 5);
  return total.match({
    ok: dollars => `Total: $${dollars}`,
    err: error => error === "nonpositive"
      ? "Order at least one item"
      : "Enter a whole number",
  });
}

orderSummary("2");   // "Total: $10"
orderSummary("0");   // "Order at least one item"
orderSummary("two"); // "Enter a whole number"
```

**Try it.** What does `orderSummary("-3")` return, and which callbacks run? Parsing succeeds, so `andThen` calls `requirePositive`. That returns an `Err`, so `map` skips the multiplication and `match` calls the `err` handler: `"Order at least one item"`.

Next, [generator composition](/guides/results/) shows how to write longer chains as straight-line code, still stopping at the first failure.
