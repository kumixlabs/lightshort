import { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useTranslations } from "use-intl";

import { Button } from "@kumix/ui/ui/button";
import { BG_DIM } from "@/lib/compositor";
import { type Segment, segmentAt, timelineTargets } from "@/lib/timeline";
import { useStore } from "@/stores/app-store";
import type { ComposeOptions, VideoInfo } from "@/types";

interface RealtimePreviewProps {
  paths: { main: string; cta?: string; reaction?: string };
  info: { main: VideoInfo; cta?: VideoInfo; reaction?: VideoInfo };
  opts: ComposeOptions;
}

function safePlay(el: HTMLVideoElement | null, onErr?: (err: unknown) => void) {
  if (!el) return;
  void el.play().catch((err) => {
    if (err instanceof DOMException && err.name === "AbortError") return;
    onErr?.(err);
  });
}

function syncTime(el: HTMLVideoElement | null, targetT: number) {
  if (!el) return;
  const dur = el.duration;
  if (dur && Number.isFinite(dur) && dur > 0) {
    delete el.dataset.pendingSyncTime;
    const exp = targetT % dur;
    if (Math.abs(el.currentTime - exp) > 0.08) {
      el.currentTime = exp;
    }
  } else {
    el.dataset.pendingSyncTime = String(targetT);
    if (el.currentTime !== 0) el.currentTime = 0;
  }
}

function flushPendingSync(el: HTMLVideoElement) {
  const pending = el.dataset.pendingSyncTime;
  if (pending === undefined) return;
  syncTime(el, Number(pending));
}

const logPlayError = (err: unknown) => console.error("Preview clip play error:", err);

/**
 * Realtime Short preview (9:16) without rendering:
 * - mode 'reaction': Main 9:16 + green screen chroma key PiP.
 * - mode 'satisfying': 9:16 satisfying blurred bg + side-by-side (Main left | Satisfying right).
 * - CTA is optional: if present, inserted at mid-duration.
 */
export function RealtimePreview({ paths, info, opts }: RealtimePreviewProps) {
  const t = useTranslations("Preview");
  const fgMain = useRef<HTMLVideoElement>(null);
  const bgMain = useRef<HTMLVideoElement>(null);
  const fgCta = useRef<HTMLVideoElement>(null);
  const bgCta = useRef<HTMLVideoElement>(null);
  const reactV = useRef<HTMLVideoElement>(null);
  const fgSat = useRef<HTMLVideoElement>(null);
  const bgSat = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  /** Segment driving the playback clock; kept in step with `time` by `applyTimeline`. */
  const segRef = useRef<Segment>(1);
  /** Last `time` pushed to React. The scrubber only resolves 0.1 s, so skip faster updates. */
  const shownRef = useRef(0);

  const rendering = Boolean(useStore((s) => s.queue));

  const hasCta = Boolean(paths.cta && info.cta);
  const hasSec = Boolean(paths.reaction);
  const isSatisfying = opts.mode === "satisfying" && hasSec;
  const mainDur = info.main.dur;
  const t1 = mainDur / 2;
  const ctaDur = hasCta && info.cta ? info.cta.dur : 0;
  const total = mainDur + ctaDur;
  const seg = segmentAt(time, { t1, ctaDur, hasCta });

  const { main: pathMain, cta: pathCta, reaction: pathReaction } = paths;

  const pauseAll = useCallback(() => {
    for (const r of [fgMain, bgMain, fgCta, bgCta, reactV, fgSat, bgSat]) {
      r.current?.pause();
    }
  }, []);

  /** Parks every clip at its position for timeline time `t`, then plays the active ones. */
  const applyTimeline = useCallback(
    (at: number, play: boolean) => {
      const { seg, main, cta, secondary } = timelineTargets(at, { t1, ctaDur, hasCta });
      segRef.current = seg;
      shownRef.current = at;
      setTime(at);
      pauseAll();

      for (const el of [fgMain.current, bgMain.current]) {
        if (el) el.currentTime = main;
      }
      for (const el of [fgCta.current, bgCta.current]) {
        if (el) el.currentTime = cta;
      }
      if (hasSec) {
        if (reactV.current) reactV.current.muted = true;
        for (const el of [reactV.current, fgSat.current, bgSat.current]) {
          if (!el) continue;
          if (secondary !== null) syncTime(el, secondary);
          if (play && seg !== 2) safePlay(el, logPlayError);
        }
      }

      if (!play) return;
      if (seg === 2) {
        safePlay(fgCta.current, logPlayError);
        safePlay(bgCta.current);
      } else {
        safePlay(fgMain.current);
        safePlay(bgMain.current);
      }
    },
    [t1, ctaDur, hasCta, hasSec, pauseAll],
  );

  // Pause playback whenever batch render starts
  useEffect(() => {
    if (rendering) {
      setPlaying(false);
      pauseAll();
    }
  }, [rendering, pauseAll]);

  // Reset playback on source media change
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on path changes
  useEffect(() => {
    setPlaying(false);
    setMediaError(false);
    applyTimeline(0, false);
  }, [pathMain, pathCta, pathReaction, opts.mode, applyTimeline]);

  // Chroma key loop draw (only for reaction mode)
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-render frame when reaction clip path changes
  useEffect(() => {
    if (opts.mode !== "reaction" || !hasSec) return;

    const hex = opts.color.startsWith("0x") ? opts.color.slice(2) : opts.color;
    const tr = Number.parseInt(hex.slice(0, 2), 16);
    const tg = Number.parseInt(hex.slice(2, 4), 16);
    const tb = Number.parseInt(hex.slice(4, 6), 16);
    if (Number.isNaN(tr + tg + tb)) return;

    const kb = 128 - 0.168736 * tr - 0.331264 * tg + 0.5 * tb;
    const kr = 128 + 0.5 * tr - 0.418688 * tg - 0.081312 * tb;
    const sim = opts.similarity;
    const feather = Math.max(opts.blend, 0.01);

    const drawOnce = () => {
      try {
        const v = reactV.current;
        const c = canvas.current;
        if (v && c && v.videoWidth > 0 && v.videoHeight > 0 && segRef.current !== 2) {
          const w = 320;
          const h = Math.round((v.videoHeight / v.videoWidth) * w);
          if (c.width !== w || c.height !== h) {
            c.width = w;
            c.height = h;
          }
          const ctx = c.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, w, h);
            try {
              const img = ctx.getImageData(0, 0, w, h);
              const d = img.data;
              for (let i = 0; i < d.length; i += 4) {
                const r = d[i];
                const g = d[i + 1];
                const b = d[i + 2];
                const du = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b - kb;
                const dv = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b - kr;
                const dist = Math.sqrt((du * du + dv * dv) / (255 * 255 * 2));
                if (dist < sim) {
                  d[i + 3] = 0;
                } else if (dist < sim + feather) {
                  d[i + 3] = Math.round((255 * (dist - sim)) / feather);
                }
              }
              ctx.putImageData(img, 0, 0);
            } catch (readErr) {
              console.warn("Chroma key readback error (fallback to raw draw):", readErr);
            }
          }
        }
      } catch (err) {
        console.error("Chroma key draw error:", err);
      }
    };

    drawOnce();
    const v = reactV.current;
    v?.addEventListener("loadeddata", drawOnce);
    v?.addEventListener("seeked", drawOnce);

    if (!playing || seg === 2) {
      return () => {
        v?.removeEventListener("loadeddata", drawOnce);
        v?.removeEventListener("seeked", drawOnce);
      };
    }

    let raf = 0;
    const loop = () => {
      drawOnce();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      v?.removeEventListener("loadeddata", drawOnce);
      v?.removeEventListener("seeked", drawOnce);
    };
  }, [opts.color, opts.similarity, opts.blend, opts.mode, hasSec, playing, seg, pathReaction]);

  // Playback clock: mirrors the active clip into `time`, hands off between segments, loops at the end
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const m = fgMain.current;
      const c = fgCta.current;
      if (!m) return;
      const publish = (at: number) => {
        if (Math.abs(at - shownRef.current) >= 0.1) {
          shownRef.current = at;
          setTime(at);
        }
      };

      if (segRef.current === 2) {
        const cur = c?.currentTime ?? 0;
        if (!c || c.ended || cur >= ctaDur - 0.05) {
          applyTimeline(t1 + ctaDur, true);
        } else {
          publish(t1 + cur);
          if (bgCta.current && Math.abs(bgCta.current.currentTime - cur) > 0.08) {
            bgCta.current.currentTime = cur;
          }
        }
      } else {
        const cur = m.currentTime;
        // Segment 3 resumes Main at t1, so its clock sits `ctaDur` behind the timeline.
        const at = segRef.current === 3 ? cur + ctaDur : cur;
        if (segRef.current === 1 && hasCta && cur >= t1) {
          applyTimeline(t1, true);
        } else if (m.ended || cur >= mainDur - 0.05) {
          applyTimeline(0, false);
          setPlaying(false);
          return;
        } else {
          publish(at);
          if (bgMain.current && Math.abs(bgMain.current.currentTime - cur) > 0.08) {
            bgMain.current.currentTime = cur;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, applyTimeline, hasCta, t1, ctaDur, mainDur]);

  function seekTo(at: number) {
    applyTimeline(at, false);
  }

  function togglePlay() {
    if (!fgMain.current) return;
    if (playing) {
      setPlaying(false);
      pauseAll();
      return;
    }
    applyTimeline(time >= total - 0.05 ? 0 : time, true);
    setPlaying(true);
  }

  const src = (p?: string) => (p ? convertFileSrc(p) : "");
  const showCta = hasCta && seg === 2;
  const rightPct = (opts.margin / 1080) * 100;
  const bottomPct = (opts.margin / 1920) * 100;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-9/16 w-full overflow-hidden rounded-lg bg-black">
        {/* ===== MODE SATISFYING ===== */}
        {isSatisfying ? (
          <>
            {/* Background: Satisfying Video Blurred */}
            <video
              ref={bgSat}
              src={src(paths.reaction)}
              muted
              playsInline
              loop
              onLoadedMetadata={(e) => flushPendingSync(e.currentTarget)}
              style={{ filter: `blur(${opts.blur ?? 20}px) brightness(${BG_DIM})` }}
              className={`absolute inset-0 size-full scale-[1.15] object-cover ${showCta ? "invisible" : ""}`}
            />

            {/* Split Screen Container: Left (Main) | Right (Satisfying) */}
            <div
              className={`absolute inset-0 flex items-center justify-center ${showCta ? "invisible" : ""}`}
            >
              <div className="flex size-full items-center">
                {/* Left: Main Video */}
                <div className="flex h-full w-1/2 items-center justify-center overflow-hidden">
                  {/* biome-ignore lint/a11y/useMediaCaption: local preview */}
                  <video
                    ref={fgMain}
                    src={src(paths.main)}
                    playsInline
                    onError={() => setMediaError(true)}
                    className="max-h-full w-full object-contain"
                  />
                </div>

                {/* Right: Satisfying Video */}
                <div className="flex h-full w-1/2 items-center justify-center overflow-hidden">
                  <video
                    ref={fgSat}
                    src={src(paths.reaction)}
                    muted
                    playsInline
                    loop
                    onLoadedMetadata={(e) => flushPendingSync(e.currentTarget)}
                    onError={() => setMediaError(true)}
                    className="max-h-full w-full object-contain"
                  />
                </div>
              </div>
            </div>
          </>
        ) : (
          /* ===== MODE REACTION (OR MAIN ONLY) ===== */
          <>
            <video
              ref={bgMain}
              src={src(paths.main)}
              muted
              playsInline
              style={{ filter: `blur(${opts.blur ?? 20}px) brightness(${BG_DIM})` }}
              className={`absolute inset-0 size-full scale-[1.15] object-cover ${showCta ? "invisible" : ""}`}
            />
            {/* biome-ignore lint/a11y/useMediaCaption: local preview */}
            <video
              ref={fgMain}
              src={src(paths.main)}
              playsInline
              onError={() => setMediaError(true)}
              className={`absolute inset-0 size-full object-contain ${showCta ? "invisible" : ""}`}
            />

            {/* Reaction Green Screen Canvas PiP */}
            {hasSec && opts.mode === "reaction" && (
              <>
                <video
                  ref={reactV}
                  src={src(paths.reaction)}
                  crossOrigin="anonymous"
                  muted
                  playsInline
                  loop
                  preload="auto"
                  onError={() => setMediaError(true)}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.muted = true;
                    flushPendingSync(e.currentTarget);
                  }}
                  className="pointer-events-none absolute inset-0 size-full object-contain opacity-[0.002]"
                />
                <canvas
                  ref={canvas}
                  className={`pointer-events-none absolute ${showCta ? "invisible" : ""}`}
                  style={{
                    width: `${opts.pipScale * 100}%`,
                    right: `${rightPct}%`,
                    bottom: `${bottomPct}%`,
                  }}
                />
              </>
            )}
          </>
        )}

        {/* ===== CTA (OPTIONAL) ===== */}
        {hasCta && paths.cta && (
          <>
            <video
              ref={bgCta}
              src={src(paths.cta)}
              muted
              playsInline
              style={{ filter: `blur(${opts.blur ?? 20}px) brightness(${BG_DIM})` }}
              className={`absolute inset-0 size-full scale-[1.15] object-cover ${showCta ? "" : "invisible"}`}
            />
            {/* biome-ignore lint/a11y/useMediaCaption: local preview */}
            <video
              ref={fgCta}
              src={src(paths.cta)}
              playsInline
              onError={() => setMediaError(true)}
              className={`absolute inset-0 size-full object-contain ${showCta ? "" : "invisible"}`}
            />
          </>
        )}

        {mediaError && (
          <div className="bg-background/80 text-muted-foreground absolute inset-x-3 bottom-3 rounded-md px-3 py-2 text-center text-xs backdrop-blur-sm">
            {t("codecUnsupported")}
          </div>
        )}
      </div>

      {/* Full width playbar */}
      <input
        className="scrub w-full cursor-pointer"
        type="range"
        aria-label={t("scrubber")}
        min={0}
        max={total * 10}
        step={1}
        value={Math.round(time * 10)}
        onChange={(e) => seekTo(+e.currentTarget.value / 10)}
      />

      {/* Controls row below playbar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Button
            variant="default"
            size="icon-sm"
            onClick={togglePlay}
            title={playing ? t("pause") : t("play")}
            aria-label={playing ? t("pause") : t("play")}
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => seekTo(0)}
            title={t("replay")}
            aria-label={t("replay")}
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>
        <span className="text-muted-foreground font-mono text-xs tabular-nums">
          {time.toFixed(1)}s / {total.toFixed(1)}s
        </span>
      </div>
    </div>
  );
}
