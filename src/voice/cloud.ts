import { isTauriRuntime } from "../desktop";
import {
  CLONE_SAMPLE_LIMIT_BYTES,
  apiErrorMessage,
  buildCloneBody,
  buildSynthesizeBody,
  buildTranscribeBody,
  decodeBase64,
  encodeBase64,
  endpoint,
  parseSynthesisPayload,
  parseTranscript,
  parseVoiceId,
  sanitizeVoicePrefix,
} from "./protocol";
import { browserChatBase, browserChatKey, readChatSecretStatus } from "../assistant/chatSecrets";
import { browserVoiceBase, browserVoiceKey, readVoiceSecretStatus } from "./secrets";

export type CloudProfile = "voice" | "chat";

type ProxyResponse = { status: number; contentType: string; bodyBase64: string };

export async function transcribeUtterance(blob: Blob) {
  const dataUri = await blobToDataUri(blob);
  const response = await postJson("/api/v1/services/aigc/multimodal-generation/generation", buildTranscribeBody(dataUri));
  const payload = parseJson(response.text);
  if (response.status >= 400) throw new Error(apiErrorMessage(payload) || `语音识别失败（${response.status}）`);
  const text = parseTranscript(payload);
  if (!text) throw new Error(apiErrorMessage(payload) || "没有识别到内容");
  return text;
}

export async function synthesizeSpeech(text: string, voiceId: string) {
  const response = await postJson("/api/v1/services/audio/tts/SpeechSynthesizer", buildSynthesizeBody(text, voiceId), {
    "X-DashScope-SSE": "enable",
  });
  if (response.status >= 400) throw new Error(apiErrorMessage(parseJson(response.text)) || `语音合成失败（${response.status}）`);
  const parsed = parseSynthesisPayload(response.text);
  if (parsed.bytes.length) return { bytes: parsed.bytes, mime: "audio/mpeg" };
  if (!parsed.url) throw new Error("语音合成没有返回音频");
  const audio = await requestBinary(parsed.url, "GET", undefined, {}, false);
  const mime = /wav/i.test(audio.contentType) ? "audio/wav" : /ogg|opus/i.test(audio.contentType) ? "audio/ogg" : "audio/mpeg";
  return { bytes: audio.bytes, mime };
}

export async function cloneVoiceSample(blob: Blob, label: string) {
  if (blob.size <= 0) throw new Error("请先录制或上传一段声音样本");
  if (blob.size > CLONE_SAMPLE_LIMIT_BYTES) throw new Error("样本请控制在 8MB 以内，大约 10 到 20 秒清晰人声即可");
  const dataUri = await blobToDataUri(blob);
  const response = await postJson("/api/v1/services/audio/tts/customization", buildCloneBody(dataUri, sanitizeVoicePrefix(label)));
  const payload = parseJson(response.text);
  if (response.status >= 400) throw new Error(apiErrorMessage(payload) || `音色复刻失败（${response.status}）`);
  return parseVoiceId(payload);
}

async function postJson(path: string, body: unknown, headers: Record<string, string> = {}, profile: CloudProfile = "voice") {
  return dashscopePost(profile, path, body, headers);
}

export async function dashscopePost(profile: CloudProfile, path: string, body: unknown, headers: Record<string, string> = {}) {
  const encoded = new TextEncoder().encode(JSON.stringify(body));
  const response = await requestBinary(await resolveUrl(profile, path), "POST", encoded, { "Content-Type": "application/json", ...headers }, true, profile);
  return { status: response.status, text: new TextDecoder().decode(response.bytes) };
}

async function resolveUrl(profile: CloudProfile, path: string) {
  if (isTauriRuntime()) {
    const status = profile === "chat" ? await readChatSecretStatus() : await readVoiceSecretStatus();
    return endpoint(status.baseUrl, path);
  }
  return endpoint(profile === "chat" ? browserChatBase() : browserVoiceBase(), path);
}

async function requestBinary(url: string, method: string, body: Uint8Array | undefined, headers: Record<string, string>, injectAuth: boolean, profile: CloudProfile = "voice") {
  if (isTauriRuntime()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const response = await invoke<ProxyResponse>("voice_proxy", {
      url,
      method,
      headers,
      bodyBase64: body ? encodeBase64(body) : null,
      injectAuth,
      profile,
    });
    return { status: response.status, contentType: response.contentType, bytes: decodeBase64(response.bodyBase64) };
  }
  const requestHeaders = { ...headers };
  if (injectAuth) {
    const key = profile === "chat" ? browserChatKey() : browserVoiceKey();
    if (!key) throw new Error(profile === "chat" ? "未配置对话密钥" : "未配置云端语音密钥");
    requestHeaders.Authorization = `Bearer ${key}`;
  }
  let response: Response;
  try {
    response = await fetch(url, { method, headers: requestHeaders, body: body ? new Blob([copyBytes(body)]) : undefined });
  } catch {
    throw new Error(profile === "chat"
      ? "无法连接对话服务。浏览器调试若被跨域拦截，请改用桌面版。"
      : "无法连接语音服务。浏览器调试若被跨域拦截，请改用桌面版。");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { status: response.status, contentType: response.headers.get("content-type") || "", bytes };
}

function copyBytes(bytes: Uint8Array) {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try { return JSON.parse(trimmed) as unknown; } catch { return null; }
  }
  const dataLines = trimmed.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter((line) => line && line !== "[DONE]");
  const data = dataLines[dataLines.length - 1];
  if (!data) return null;
  try { return JSON.parse(data) as unknown; } catch { return null; }
}

export function blobToDataUri(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      if (!value.startsWith("data:")) {
        reject(new Error("无法读取音频样本"));
        return;
      }
      resolve(value.startsWith("data:;") || value.startsWith("data:application/octet-stream")
        ? value.replace(/^data:[^,]*/, "data:audio/webm")
        : value);
    };
    reader.onerror = () => reject(reader.error ?? new Error("无法读取音频样本"));
    reader.readAsDataURL(blob);
  });
}
