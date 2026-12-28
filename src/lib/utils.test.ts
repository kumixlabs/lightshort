import { describe, expect, test } from "bun:test";

import { basename, combinations, formatBytes, formatDuration, joinPath, stem } from "./utils";

describe("utils", () => {
  test("batch lookup preserves main, CTA and secondary order without expanding the product", () => {
    const clips = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        path: `${prefix}${i}.mp4`,
        info: { w: 90, h: 160, fps: 30, dur: 1, audio: false },
      }));
    const main = clips("m", 100);
    const batch = combinations({ main, cta: clips("c", 50), reaction: clips("r", 50) });
    expect(batch.length).toBe(250000);
    expect(batch.at(2501)?.name).toBe("m1__c0__r1");
    expect(batch.at(249999)?.name).toBe("m99__c49__r49");
    expect(batch.at(250000)).toBeUndefined();
    expect(combinations({ main, cta: [], reaction: [] }).at(2)?.name).toBe("m2");
    expect(combinations({ main: [], cta: [], reaction: [] }).at(0)).toBeUndefined();
  });

  test("basename handles unix and windows paths", () => {
    expect(basename("/path/to/video.mp4")).toBe("video.mp4");
    expect(basename("C:\\videos\\sub\\clip.mov")).toBe("clip.mov");
    expect(basename("simple.mp4")).toBe("simple.mp4");
  });

  test("stem strips extension, sanitizes characters, and caps length", () => {
    expect(stem("/path/to/video.mp4")).toBe("video");
    expect(stem("C:\\My Videos\\clip #1 (final).mov")).toBe("clip_1_final_");
    expect(stem(`${"a".repeat(120)}.mp4`).length).toBe(80);
  });

  test("joinPath preserves native separator", () => {
    expect(joinPath("C:\\Videos\\", "out.mp4")).toBe("C:\\Videos\\out.mp4");
    expect(joinPath("/home/user/videos/", "/out.mp4")).toBe("/home/user/videos/out.mp4");
  });

  test("formatDuration formats seconds to m:ss.s", () => {
    expect(formatDuration(0)).toBe("0:00.0");
    expect(formatDuration(65.4)).toBe("1:05.4");
    expect(formatDuration(120)).toBe("2:00.0");
  });

  test("formatBytes picks the largest unit and trims zeros", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-10)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5 GB");
  });
});
