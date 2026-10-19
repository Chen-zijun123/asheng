import type { AppSnapshot, ReminderPayload } from "./models";

export function isTauriRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

export function isMobileRuntime() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function isDesktopRuntime() {
  return isTauriRuntime() && !isMobileRuntime();
}

export async function loadDesktopSnapshot(): Promise<Partial<AppSnapshot> | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const raw = await invoke<string | null>("load_state");
    return raw ? JSON.parse(raw) as Partial<AppSnapshot> : null;
  } catch (error) {
    console.warn("无法读取阿笙本地快照", error);
    return null;
  }
}

export async function saveDesktopSnapshot(snapshot: AppSnapshot) {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_state", { state: JSON.stringify(snapshot) });
  } catch (error) {
    console.warn("无法保存阿笙本地快照", error);
  }
}

export async function showFloatingWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_floating_window", { visible: true });
  return true;
}

export async function hideFloatingWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_floating_window", { visible: false });
  return true;
}

export async function hideReminderWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_reminder_window", { visible: false });
  return true;
}

export async function openMainWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("show_main_window");
  return true;
}

export async function syncDisplayName(name: string) {
  document.title = name || "阿笙";
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_display_name", { name });
  } catch (error) {
    console.warn("无法同步自定义软件名称", error);
  }
}

export async function startWindowDrag() {
  if (!isDesktopRuntime()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().startDragging();
}

export async function setFloatingCompact(compact: boolean) {
  return setFloatingSize(compact ? "compact" : "standard");
}

const floatingWindowSizes = {
  compact: { width: 340, height: 92, minHeight: 86 },
  standard: { width: 340, height: 500, minHeight: 430 },
  expanded: { width: 410, height: 720, minHeight: 430 },
} as const;

export async function setFloatingSize(mode: "compact" | "standard" | "expanded") {
  if (!isDesktopRuntime()) return;
  const [{ getCurrentWindow }, { LogicalSize }] = await Promise.all([
    import("@tauri-apps/api/window"),
    import("@tauri-apps/api/dpi"),
  ]);
  const { width, height, minHeight } = floatingWindowSizes[mode];
  const floatingWindow = getCurrentWindow();
  if (floatingWindow.label !== "floating") return;
  await floatingWindow.setMinSize(new LogicalSize(320, minHeight));
  await floatingWindow.setSize(new LogicalSize(width, height));
}

export async function restoreFloatingWindowSize(mode: "compact" | "standard" | "expanded") {
  if (!isDesktopRuntime()) return;
  const [{ getCurrentWindow }, { LogicalSize }] = await Promise.all([
    import("@tauri-apps/api/window"),
    import("@tauri-apps/api/dpi"),
  ]);
  const floatingWindow = getCurrentWindow();
  if (floatingWindow.label !== "floating") return;
  const { minHeight, height } = floatingWindowSizes[mode];
  const currentHeight = (await floatingWindow.innerSize()).height / (await floatingWindow.scaleFactor());
  await floatingWindow.setMinSize(new LogicalSize(320, minHeight));
  if (currentHeight < minHeight || (mode === "compact" && currentHeight > 125)) {
    const currentWidth = (await floatingWindow.innerSize()).width / (await floatingWindow.scaleFactor());
    await floatingWindow.setSize(new LogicalSize(Math.max(320, currentWidth), height));
  }
}

export async function showCompanionWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_companion_window", { visible: true });
  return true;
}

export async function hideCompanionWindow() {
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_companion_window", { visible: false });
  return true;
}

export async function setCompanionExpanded(expanded: boolean) {
  if (!isDesktopRuntime()) return;
  const [{ getCurrentWindow }, { LogicalSize }] = await Promise.all([
    import("@tauri-apps/api/window"),
    import("@tauri-apps/api/dpi"),
  ]);
  await getCurrentWindow().setSize(new LogicalSize(expanded ? 420 : 190, expanded ? 510 : 250));
}

export async function toggleAppFullscreen() {
  if (isDesktopRuntime()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const appWindow = getCurrentWindow();
    const next = !(await appWindow.isFullscreen());
    await appWindow.setFullscreen(next);
    return next;
  }
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return false;
  }
  await document.documentElement.requestFullscreen();
  return true;
}

export async function setAppFullscreen(fullscreen: boolean) {
  if (isDesktopRuntime()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setFullscreen(fullscreen);
    return fullscreen;
  }
  if (fullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen();
  if (!fullscreen && document.fullscreenElement) await document.exitFullscreen();
  return fullscreen;
}

export async function pickLocalAudioFiles(): Promise<string[]> {
  if (!isDesktopRuntime()) return [];
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: true,
    directory: false,
    filters: [{ name: "本地音乐", extensions: ["mp3", "flac", "wav", "m4a", "ogg", "aac"] }],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function localAssetUrl(path: string) {
  if (!isDesktopRuntime()) return path;
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(path);
}

export async function prepareNotifications() {
  if (!("Notification" in window)) return;
  let permission = Notification.permission;
  if (permission === "default") permission = await Notification.requestPermission();
  return permission === "granted";
}

export async function notifyUser(title: string, body: string) {
  const ready = await prepareNotifications();
  if (!ready) return;
  const permission = Notification.permission;
  if (permission === "granted") new Notification(title, { body, silent: false });
}

export async function playReminderSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    await context.resume();
    const start = context.currentTime;
    [659.25, 783.99, 987.77].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const noteStart = start + index * .18;
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(.18, noteStart + .025);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + .22);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteStart + .24);
    });
    window.setTimeout(() => void context.close(), 1_100);
  } catch {
    // Native notification sound still acts as a fallback.
  }
}

export async function showReminder(payload: ReminderPayload, sound = true) {
  localStorage.setItem("asheng-active-reminder", JSON.stringify(payload));
  if (sound) await playReminderSound();
  void notifyUser(payload.title, payload.description);
  if (!isDesktopRuntime()) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("toggle_reminder_window", { visible: true });
  return true;
}
