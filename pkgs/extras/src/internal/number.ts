import { Result } from "modus.ts";
import { InvalidNumberError } from "modus.ts/num";

export const invalid = (parameter: InvalidNumberError["parameter"], value: number, expected: string) =>
  Result.err(new InvalidNumberError({ parameter, value, message: `Expected ${parameter} to be ${expected}` }));
