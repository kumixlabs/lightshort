/** Preview timeline: Main split at its midpoint with an optional CTA spliced between the halves. */
export type Segment = 1 | 2 | 3;

export interface Timeline {
  /** Main's midpoint; the CTA starts here. */
  t1: number;
  ctaDur: number;
  hasCta: boolean;
}

/** 1 = Main first half, 2 = CTA, 3 = Main second half. */
export function segmentAt(t: number, { hasCta, t1, ctaDur }: Timeline): Segment {
  if (!hasCta || t < t1) return 1;
  return t < t1 + ctaDur ? 2 : 3;
}

/**
 * Clock positions of each clip at timeline time `t`. The secondary clip (looped
 * reaction / satisfying video) follows Main and rests under the CTA (`null`).
 */
export function timelineTargets(t: number, tl: Timeline) {
  const seg = segmentAt(t, tl);
  const main = seg === 2 ? tl.t1 : seg === 3 ? t - tl.ctaDur : t;
  return {
    seg,
    main,
    cta: seg === 1 ? 0 : seg === 2 ? t - tl.t1 : tl.ctaDur,
    secondary: seg === 2 ? null : main,
  };
}
