# @modus.ts/math

Exact numerics that `number` cannot give you. Install with `pnpm add modus.ts @modus.ts/math`;
it targets `modus.ts` 1.0.0. Basic predicates, checked arithmetic, `average` and `median` stay in
core's `Num`.

| Module | Use it for |
| --- | --- |
| `BigDecimal` | Money and measurements: exact `+ - ×`, division with an explicit scale and rounding |
| `Rational` | Fractions like `1/3` that must stay exact through a chain of operations |
| `Stats` | Variance, standard deviation, percentiles, mode, covariance and correlation |
| `IntegerMath` | Combinatorics (`factorial`, `binomial`), number theory (`isPrime`, `primeFactors`, `extendedGcd`), modular arithmetic (`modInverse`, `modPow`, `moduloComplement`) and `largestRemainderShares` for splitting whole units fairly |
| `MathError` | The one tagged error these modules return, with a `kind` |

```ts
import { BigDecimal, IntegerMath, Rational, Stats } from "@modus.ts/math";

const price = BigDecimal.parse("19.99").getOrThrow();
price.mul(BigDecimal.fromInt(3n)).getOrThrow().toString();   // "59.97"
BigDecimal.parse("0.1").getOrThrow().add(BigDecimal.parse("0.2").getOrThrow()).toString(); // "0.3"

price.div(BigDecimal.fromInt(3n), { scale: 2 }).getOrThrow().toString(); // "6.66"
price.toFixed(3).getOrThrow();                                      // "19.990"

const third = Rational.make(1n, 3n).getOrThrow();
third.add(third).add(third).toString();                      // "1"

Stats.percentile([1, 2, 3, 4, 5], 90).getOrThrow();           // 4.6

IntegerMath.binomial(52, 5).getOrThrow();                     // 2598960
IntegerMath.largestRemainderShares([100, 100, 100], 3, 100).getOrThrow(); // [34, 33, 33]
```

## Rules

- Values are immutable and normalized, so `Equal.equals` and `Hash.hash` treat `1.50` and `1.5`,
  or `2/4` and `1/2`, as the same value.
- Addition, subtraction and multiplication are exact. Division never guesses: `BigDecimal.div`
  takes a `scale` and a `rounding` (`halfEven` by default, matching `java.math.RoundingMode`).
- Nothing here throws. Failures return a `Result` with a `MathError` (`DivisionByZero`, `Parse`,
  `InvalidInput`, `EmptyInput`). `Stats` never returns `NaN`.
- Anything that takes a `scale` returns a `Result` (`make`, `round`, `toFixed`, `div`,
  `Rational.toBigDecimal`) and `mul`, whose scale is the sum of its operands'. `fromInt` with a `number` also
  returns a `Result`. Pass a `bigint` for a plain value. `add`, `sub`, `neg` and `abs` are total.
- `BigDecimal.fromNumber(0.1)` uses the shortest spelling of the number, so it becomes exactly
  `0.1`, not the nearest binary fraction.
- Scales and exponents are limited to ±100000 so a small input cannot allocate unbounded memory.
