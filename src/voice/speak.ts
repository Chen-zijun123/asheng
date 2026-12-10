import { prefersEnglish } from "../assistant/chatProtocol";
import type { AssistantVoiceSettings } from "../models";
import { synthesizeSpeech } from "./cloud";
import { resolveCloudVoiceId } from "./protocol";
import { readVoiceSecretStatus } from "./secrets";

type SpeakHooks = {
  onStart?: () => void;
  onEnd?: () => void;
  onNotice?: (message: string) => void;
};

let token = 0;
let currentAudio: HTMLAudioElement | null = null;
let currentUrl = "";

export function stopSpeaking() {
  token += 1;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = "";
    currentAudio = null;
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = "";
  }
  window.speechSynthesis?.cancel();
}

export async function speakText(text: string, voice: AssistantVoiceSettings, hooks: SpeakHooks = {}) {
  const spoken = text.trim();
  stopSpeaking();
  const current = token;
  if (!spoken || voice.speakReplies === false) {
    hooks.onEnd?.();
    return;
  }
  if (voice.engine === "dashscope") {
    const status = await readVoiceSecretStatus();
    if (current !== token) return;
    if (!status.configured) hooks.onNotice?.("未配置云端密钥，已改用系统语音。");
    else {
      try {
        const voiceId = resolveCloudVoiceId(voice);
        const audio = await synthesizeSpeech(spoken, voiceId);
        if (current !== token) return;
        hooks.onNotice?.("");
        await playBytes(audio.bytes, audio.mime, current, hooks);
        return;
      } catch (error) {
        if (current !== token) return;
        hooks.onNotice?.(`云端播报失败，已改用系统语音。${publicVoiceError(error)}`);
      }
    }
  }
  if (current !== token) return;
  const started = speakWithSystem(spoken, current, hooks);
  if (!started && current === token) hooks.onEnd?.();
}

export function publicVoiceError(error: unknown) {
  const raw = typeof error === "string" ? error : error instanceof Error ? error.message : "语音服务暂时不可用";
  return raw.replace(/sk-[A-Za-z0-9_-]+/g, "sk-***").replace(/\s+/g, " ").trim().slice(0, 160);
}

function playBytes(bytes: Uint8Array, mime: string, current: number, hooks: SpeakHooks) {
  return new Promise<void>((resolve) => {
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: mime }));
    const audio = new Audio(url);
    currentAudio = audio;
    currentUrl = url;
    const done = () => {
      if (currentUrl === url) {
        URL.revokeObjectURL(url);
        currentUrl = "";
        currentAudio = null;
      }
      if (current === token) hooks.onEnd?.();
      resolve();
    };
    audio.onplay = () => { if (current === token) hooks.onStart?.(); };
    audio.onended = done;
    audio.onerror = done;
    void audio.play().catch(done);
  });
}

function speakWithSystem(text: string, current: number, hooks: SpeakHooks) {
  if (!("speechSynthesis" in window)) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  const english = prefersEnglish(text);
  const applyVoice = () => {
    const voices = window.speechSynthesis.getVoices();
    utterance.voice = english
      ? voices.find((voice) => /^en/i.test(voice.lang)) ?? null
      : voices.find((voice) => /zh-CN/i.test(voice.lang) && /Microsoft|Google/i.test(voice.name)) ?? voices.find((voice) => /zh/i.test(voice.lang)) ?? null;
  };
  applyVoice();
  utterance.lang = english ? "en-US" : "zh-CN";
  utterance.rate = 0.92;
  utterance.pitch = 0.78;
  utterance.onstart = () => { if (current === token) hooks.onStart?.(); };
  utterance.onend = () => { if (current === token) hooks.onEnd?.(); };
  utterance.onerror = () => { if (current === token) hooks.onEnd?.(); };
  if (!utterance.voice) window.speechSynthesis.addEventListener("voiceschanged", applyVoice, { once: true });
  window.speechSynthesis.speak(utterance);
  return true;
}
