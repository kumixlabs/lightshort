import { describe, expect, test } from "bun:test";

import en from "../../messages/en.json";
import id from "../../messages/id.json";

/** Enforces 1:1 key tree, non-empty strings, and ICU placeholder parity across locales. */
describe("locale parity", () => {
  test("en and id have identical key trees", () => {
    expect(keyPaths(id)).toEqual(keyPaths(en));
  });

  test("no empty values in either locale", () => {
    expect(emptyPaths(en)).toEqual([]);
    expect(emptyPaths(id)).toEqual([]);
  });

  test("ICU placeholder tokens match across locales", () => {
    const enLeaves = leafMap(en);
    const idLeaves = leafMap(id);
    const mismatches: string[] = [];
    for (const [path, value] of enLeaves) {
      const other = idLeaves.get(path);
      if (other === undefined) continue;
      const tokens = (text: string) =>
        [...text.matchAll(/\{(\w+)(?=[,}])/g)]
          .map((m) => m[1])
          .sort()
          .join(",");
      if (tokens(value) !== tokens(other)) {
        mismatches.push(path);
      }
    }
    expect(mismatches).toEqual([]);
  });
});

function keyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

function emptyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) {
    return typeof value === "string" && value.trim() === "" ? [prefix] : [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    emptyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

function leafMap(
  value: unknown,
  prefix = "",
  out = new Map<string, string>(),
): Map<string, string> {
  if (typeof value !== "object" || value === null) {
    out.set(prefix, String(value));
  } else {
    for (const [key, child] of Object.entries(value)) {
      leafMap(child, prefix ? `${prefix}.${key}` : key, out);
    }
  }
  return out;
}
