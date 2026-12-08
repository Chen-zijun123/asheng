import type { AssistantVoiceSettings } from "../models";

export const DASHSCOPE_DEFAULT_BASE = "https://dashscope.aliyuncs.com";
export const COSYVOICE_MODEL = "cosyvoice-v3-flash";
export const ASR_MODEL = "qwen3-asr-flash";
export const CLONE_VOICE_ID = "clone";
export const CLONE_SAMPLE_LIMIT_BYTES = 8_000_000;

export const CLOUD_VOICES = [
  { id: "longanyang", name: "龙安洋", trait: "阳光男声" },
  { id: "longanhuan", name: "龙安欢", trait: "元气女声" },
  { id: "longanwen_v3", name: "龙安温", trait: "知性女声" },
  { id: "longanlang_v3", name: "龙安朗", trait: "清爽男声" },
  { id: "longxiaochun_v3", name: "龙小淳", trait: "助手女声" },
  { id: "longanyun_v3", name: "龙安昀", trait: "暖男声" },
  { id: "longwan_v3", name: "龙婉", trait: "柔声女声" },
  { id: "longanzhi_v3", name: "龙安智", trait: "轻熟男声" },
] as const;

export const CLONE_PROMPT = "你好，我是阿笙。今天我们把重要的事情慢慢做完，声音请保持平稳、清晰。";

export function sanitizeVoicePrefix(label: string) {
  const ascii = label.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  return ascii || "asheng";
}

export function resolveCloudVoiceId(voice: Pick<AssistantVoiceSettings, "cloudVoiceId" | "clonedVoiceId">) {
  if (voice.cloudVoiceId === CLONE_VOICE_ID) {
    if (!voice.clonedVoiceId.trim()) throw new Error("还没有可用的复刻音色");
    return voice.clonedVoiceId.trim();
  }
  if (CLOUD_VOICES.some((item) => item.id === voice.cloudVoiceId)) return voice.cloudVoiceId;
  return CLOUD_VOICES[0].id;
}

export function buildTranscribeBody(audioDataUri: string) {
  return {
    model: ASR_MODEL,
    input: {
      messages: [{ role: "user", content: [{ audio: audioDataUri }] }],
    },
    parameters: {
      asr_options: { language: "zh", enable_itn: true },
    },
  };
}

export function buildSynthesizeBody(text: string, voice: string) {
  return {
    model: COSYVOICE_MODEL,
    input: {
      text,
      voice,
      format: "mp3",
      sample_rate: 24000,
      rate: 0.95,
    },
  };
}

export function buildCloneBody(audioDataUri: string, prefix: string) {
  return {
    model: "voice-enrollment",
    input: {
      action: "create_voice",
      target_model: COSYVOICE_MODEL,
      prefix,
      audio: audioDataUri,
      language_hints: ["zh"],
    },
  };
}

export function apiErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as { message?: unknown; code?: unknown; error?: { message?: unknown; code?: unknown }; output?: { message?: unknown } };
  const message = firstString(record.message) || firstString(record.error?.message) || firstString(record.output?.message);
  const code = firstString(record.code) || firstString(record.error?.code);
  if (!message) return "";
  return code ? `${code}: ${message}` : message;
}

export function parseTranscript(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as { output?: { choices?: unknown; text?: unknown }; choices?: unknown };
  const choices = Array.isArray(record.output?.choices) ? record.output.choices : Array.isArray(record.choices) ? record.choices : [];
  const message = choices[0] && typeof choices[0] === "object" ? (choices[0] as { message?: { content?: unknown } }).message : undefined;
  const content = message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") return (part as { text: string }).text;
      return "";
    }).join("").trim();
  }
  return firstString(record.output?.text);
}

export function parseVoiceId(payload: unknown) {
  if (!payload || typeof payload !== "object") throw new Error(apiErrorMessage(payload) || "没有返回音色编号");
  const voiceId = (payload as { output?: { voice_id?: unknown } }).output?.voice_id;
  if (typeof voiceId === "string" && voiceId.trim()) return voiceId.trim();
  throw new Error(apiErrorMessage(payload) || "没有返回音色编号");
}

export function parseSynthesisPayload(body: string): { bytes: Uint8Array; url: string } {
  const chunks: Uint8Array[] = [];
  let url = "";
  let error = "";
  const collect = (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const audio = (payload as { output?: { audio?: { data?: unknown; url?: unknown } } }).output?.audio;
    if (typeof audio?.data === "string" && audio.data.trim()) chunks.push(decodeBase64(audio.data));
    if (typeof audio?.url === "string" && audio.url.trim()) url = audio.url.trim();
    const message = apiErrorMessage(payload);
    if (message) error = message;
  };
  const trimmed = body.trim();
  if (!trimmed) throw new Error("语音合成没有返回内容");
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) collect(JSON.parse(trimmed) as unknown);
  else {
    let dataLines: string[] = [];
    const flush = () => {
      if (!dataLines.length) return;
      const raw = dataLines.join("\n").trim();
      dataLines = [];
      if (!raw || raw === "[DONE]") return;
      try { collect(JSON.parse(raw) as unknown); } catch { /* ignore a non-json keepalive line */ }
    };
    for (const line of body.split(/\r?\n/)) {
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      else if (!line.trim()) flush();
    }
    flush();
  }
  const bytes = concatBytes(chunks);
  if (!bytes.length && !url && error) throw new Error(error);
  return { bytes, url };
}

export function decodeBase64(input: string) {
  const clean = input.replace(/\s/g, "");
  if (!clean) return new Uint8Array();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function encodeBase64(bytes: Uint8Array) {
  let binary = "";
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

export function endpoint(base: string, path: string) {
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

function firstString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function concatBytes(chunks: Uint8Array[]) {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
