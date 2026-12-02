import { describe, expect, test } from "bun:test";
import { Glob } from "bun";

import en from "../../messages/en.json";

/** `t("key")` calls are untyped strings, so a typo would render as "Header.foo" at runtime. */
describe("i18n usage", () => {
  test("every translation key used in src exists in the catalog", async () => {
    const missing: string[] = [];
    for await (const file of new Glob("src/**/*.{ts,tsx}").scan(".")) {
      const src = await Bun.file(file).text();
      const aliases = [...src.matchAll(/const (\w+) = useTranslations\("(\w+)"\)/g)];
      for (const [, name, ns] of aliases) {
        for (const [, key] of src.matchAll(new RegExp(`\\b${name}\\("([\\w.]+)"`, "g"))) {
          if (lookup(en, `${ns}.${key}`) === undefined) missing.push(`${file}: ${ns}.${key}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

function lookup(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], obj);
}
