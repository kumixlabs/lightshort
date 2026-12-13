import { describe, expect, test } from "bun:test";

import { segmentAt, timelineTargets } from "./timeline";

// Main is 10 s long (halves of 5 s) with a 3 s CTA spliced in: 13 s total.
const tl = { t1: 5, ctaDur: 3, hasCta: true };
const noCta = { ...tl, hasCta: false };

describe("timeline", () => {
  test("without a CTA everything is segment 1 tracking Main", () => {
    expect(segmentAt(12.9, noCta)).toBe(1);
    expect(timelineTargets(2.5, noCta)).toEqual({ seg: 1, main: 2.5, cta: 0, secondary: 2.5 });
  });

  test("segment 1 tracks Main and rests the CTA at its start", () => {
    expect(segmentAt(4.99, tl)).toBe(1);
    expect(timelineTargets(4.5, tl)).toEqual({ seg: 1, main: 4.5, cta: 0, secondary: 4.5 });
  });

  test("segment 2 plays the CTA while Main and the secondary hold at t1", () => {
    expect(segmentAt(5, tl)).toBe(2);
    expect(timelineTargets(7.5, tl)).toEqual({ seg: 2, main: 5, cta: 2.5, secondary: null });
  });

  test("segment 3 resumes Main and the secondary after the CTA", () => {
    expect(segmentAt(8, tl)).toBe(3);
    expect(timelineTargets(8, tl)).toEqual({ seg: 3, main: 5, cta: 3, secondary: 5 });
    expect(timelineTargets(13, tl)).toEqual({ seg: 3, main: 10, cta: 3, secondary: 10 });
  });
});
