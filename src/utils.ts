import type { Track } from "./models";

export function formatClock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return Math.floor(safe / 60).toString().padStart(2, "0") + ":" + (safe % 60).toString().padStart(2, "0");
}

export function formatAudioTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  return formatClock(seconds);
}

export function fileStem(path: string) {
  const name = path.split(/[\\/]/).pop() ?? "本地音乐";
  return name.replace(/\.[^.]+$/, "");
}

export function safeTrack(track: Track): Track {
  return { ...track, src: track.src?.startsWith("blob:") ? undefined : track.src };
}

export function downloadText(filename: string, content: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
