import { describe, expect, test } from "bun:test";
import { Glob } from "bun";

import en from "../../messages/en.json";

/** `t("key")` calls are untyped strings, so a typo would render as "Header.foo" at runtime. */
describe("i18n usage", () => {
  test("literal translation keys used in src exist in the catalog", async () => {
    const missing: string[] = [];
    for await (const file of new Glob("src/**/*.{ts,tsx}").scan(".")) {
      const src = await Bun.file(file).text();
      const aliases = [...src.matchAll(/const (\w+) = useTranslations\((?:"([\w.]+)")?\)/g)];
      for (let i = 0; i < aliases.length; i++) {
        const match = aliases[i];
        const [, name, ns] = match;
        const start = match.index ?? 0;
        const nextSameName = aliases.slice(i + 1).find((m) => m[1] === name);
        const slice = src.slice(start, nextSameName?.index ?? src.length);
        const callRe = new RegExp(`\\b${name}(?:\\.(?:rich|markup|raw))?\\("([\\w.]+)"`, "g");
        for (const [, key] of slice.matchAll(callRe)) {
          const path = ns ? `${ns}.${key}` : key;
          if (lookup(en, path) === undefined) missing.push(`${file}: ${path}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

function lookup(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], obj);
}
