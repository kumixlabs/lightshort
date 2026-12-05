import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";

import { isTauri } from "@/lib/tauri";
import type { VideoInfo, VideoItem } from "@/types";

export async function probeVideo(path: string): Promise<VideoInfo> {
  if (!isTauri()) throw new Error("Not running inside Tauri");
  return invoke<VideoInfo>("probe", { path });
}

export async function composeVideo(args: string[]): Promise<void> {
  if (!isTauri()) throw new Error("Not running inside Tauri");
  return invoke<void>("compose", { args });
}

export async function cancelCompose(): Promise<void> {
  if (!isTauri()) return;
  return invoke<void>("cancel_compose").catch(() => {});
}

export async function pickVideos(): Promise<{ items: VideoItem[]; failed: string[] }> {
  if (!isTauri()) return { items: [], failed: [] };
  const res = await openDialog({
    multiple: true,
    filters: [{ name: "Video", extensions: ["mp4", "mov", "mkv", "webm", "avi"] }],
  });
  if (!res) return { items: [], failed: [] };
  const paths = Array.isArray(res) ? res : [res];
  const results = await Promise.allSettled(
    paths.map(async (path) => ({
      path,
      info: await probeVideo(path),
    })),
  );
  const items: VideoItem[] = [];
  const failed: string[] = [];
  results.forEach((result, i) => {
    if (result.status === "fulfilled") {
      items.push(result.value);
    } else {
      failed.push(paths[i]);
    }
  });
  return { items, failed };
}

export async function pickOutputDirectory(): Promise<string | null> {
  if (!isTauri()) return null;
  const result = await openDialog({
    directory: true,
    multiple: false,
  });
  return typeof result === "string" ? result : null;
}

export async function openFolder(path: string): Promise<void> {
  if (!isTauri()) return;
  return invoke<void>("open_folder", { path });
}

export async function checkFfmpeg(): Promise<string> {
  if (!isTauri()) return "";
  return invoke<string>("check_ffmpeg");
}

export async function readAppConfig(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>("read_app_config").catch(() => null);
}

export async function writeAppConfig(content: string): Promise<void> {
  if (!isTauri()) return;
  return invoke<void>("write_app_config", { content });
}

export async function getDefaultVideoDir(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>("get_default_video_dir").catch(() => null);
}
