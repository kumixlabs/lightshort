import type { Combo, PanelKey, VideoItem } from "@/types";

export { cn } from "@kumix/utils";

export function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

export function stem(path: string, maxLen = 80): string {
  const sanitized = basename(path)
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w-]+/g, "_");
  return sanitized.length > maxLen ? sanitized.slice(0, maxLen) : sanitized;
}

export function combinations({ main, cta, reaction }: Record<PanelKey, VideoItem[]>) {
  const columns = reaction.length || 1;
  const perMain = (cta.length || 1) * columns;
  const length = main.length * perMain;
  return {
    length,
    at(index: number): Combo | undefined {
      if (!Number.isInteger(index) || index < 0 || index >= length) return undefined;
      const m = main[Math.floor(index / perMain)];
      const c = cta[Math.floor((index % perMain) / columns)];
      const r = reaction[index % columns];
      const parts = [stem(m.path)];
      if (c) parts.push(stem(c.path));
      if (r) parts.push(stem(r.path));
      return { m, c, r, name: parts.join("__") };
    },
  };
}

export function joinPath(dir: string, file: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  const cleanDir = dir.replace(/[\\/]+$/, "");
  const cleanFile = file.replace(/^[\\/]+/, "");
  return cleanDir ? `${cleanDir}${sep}${cleanFile}` : cleanFile;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${m}:${s}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${parseFloat((bytes / 1024 ** i).toFixed(2))} ${units[i]}`;
}
