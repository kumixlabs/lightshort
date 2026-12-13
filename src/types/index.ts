export type Theme = "light" | "dark" | "system";
export type Locale = "en" | "id";
export type OverlayMode = "reaction" | "satisfying";

export interface VideoInfo {
  w: number;
  h: number;
  fps: number;
  dur: number;
  /** False when the file has no audio stream (screen recordings, silent clips). */
  audio: boolean;
}

export interface ComposeOptions {
  mode: OverlayMode;
  pipScale: number;
  margin: number;
  color: string;
  similarity: number;
  blend: number;
  blur: number;
}

export interface VideoItem {
  path: string;
  info: VideoInfo;
}

export interface Combo {
  m: VideoItem;
  c?: VideoItem;
  r?: VideoItem;
  name: string;
}

export type PanelKey = "main" | "cta" | "reaction";

export interface QueueProgress {
  done: number;
  /** Seconds of the current render reported by FFmpeg (`out_time`). */
  elapsed: number;
  total: number;
}

export interface AppSettings {
  theme: Theme;
  locale: Locale;
}
