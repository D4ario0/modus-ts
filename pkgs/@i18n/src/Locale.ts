/**
 * Canonicalize language tags and look up the closest available locale.
 * @example
 * ```ts
 * import { Locale } from "@modus.ts/i18n";
 * Locale.match(["es-EC", "en"], ["en", "es"]); // "es"
 * ```
 * @module
 */

/** Canonicalize a language tag and expose its language, script, region and extensions. Invalid tags give undefined. */
export function parse(input: string): Intl.Locale | undefined {
  try { return new Intl.Locale(input); } catch { return undefined; }
}

/** Try the full tag, then drop extensions and less specific subtags in order. */
export function fallbackChain(locale: Intl.Locale): string[] {
  const tags = [locale.toString()];
  let base = locale.baseName;
  if (base !== tags[0]) tags.push(base);
  while (base.includes("-")) {
    base = base.slice(0, base.lastIndexOf("-"));
    tags.push(base);
  }
  return tags;
}

/** Search in preference order. Return the original available spelling, or undefined on a miss. Invalid tags are skipped. */
export function match<const T extends string>(
  preferred: string | readonly string[], available: readonly T[],
): T | undefined {
  const supported = new Map<string, T>();
  for (const tag of available) {
    const canonical = parse(tag)?.toString();
    if (canonical !== undefined && !supported.has(canonical)) supported.set(canonical, tag);
  }
  for (const tag of typeof preferred === "string" ? [preferred] : preferred) {
    const parsed = parse(tag);
    if (!parsed) continue;
    for (const candidate of fallbackChain(parsed)) {
      const found = supported.get(candidate);
      if (found !== undefined) return found;
    }
  }
}
