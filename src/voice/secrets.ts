import { isTauriRuntime } from "../desktop";
import { DASHSCOPE_DEFAULT_BASE } from "./protocol";

const BROWSER_SECRET_KEY = "asheng-voice-secret-v1";

export type VoiceSecretStatus = {
  configured: boolean;
  source: "settings" | "env" | "none";
  baseUrl: string;
};

type BrowserSecret = { dashscopeApiKey?: string; baseUrl?: string };

export async function readVoiceSecretStatus(): Promise<VoiceSecretStatus> {
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<VoiceSecretStatus>("voice_secret_status");
  }
  const stored = readBrowserSecret();
  if (stored.dashscopeApiKey) return { configured: true, source: "settings", baseUrl: stored.baseUrl || browserEnvBase() };
  if (browserEnvKey()) return { configured: true, source: "env", baseUrl: browserEnvBase() };
  return { configured: false, source: "none", baseUrl: browserEnvBase() };
}

export async function saveVoiceSecret(apiKey: string, baseUrl: string) {
  const key = apiKey.trim();
  const base = baseUrl.trim();
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_voice_secret", { apiKey: key, baseUrl: base });
    return;
  }
  const current = readBrowserSecret();
  const nextKey = key || current.dashscopeApiKey || browserEnvKey();
  if (!nextKey) throw new Error("请先填写 API Key");
  if (key && (key.length < 8 || key.length > 256 || /[\r\n]/.test(key))) throw new Error("API Key 格式不正确");
  localStorage.setItem(BROWSER_SECRET_KEY, JSON.stringify({ dashscopeApiKey: nextKey, baseUrl: base }));
}

export async function clearVoiceSecret() {
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("clear_voice_secret");
    return;
  }
  localStorage.removeItem(BROWSER_SECRET_KEY);
}

export function browserVoiceKey() {
  return readBrowserSecret().dashscopeApiKey || browserEnvKey();
}

export function browserVoiceBase() {
  return readBrowserSecret().baseUrl || browserEnvBase();
}

function readBrowserSecret(): Required<BrowserSecret> {
  try {
    const parsed = JSON.parse(localStorage.getItem(BROWSER_SECRET_KEY) || "{}") as BrowserSecret;
    return {
      dashscopeApiKey: typeof parsed.dashscopeApiKey === "string" ? parsed.dashscopeApiKey.trim() : "",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl.trim() : "",
    };
  } catch {
    return { dashscopeApiKey: "", baseUrl: "" };
  }
}

function browserEnvKey() {
  return (import.meta.env.VITE_DASHSCOPE_API_KEY || "").trim();
}

function browserEnvBase() {
  return (import.meta.env.VITE_DASHSCOPE_BASE_URL || "").trim() || DASHSCOPE_DEFAULT_BASE;
}
