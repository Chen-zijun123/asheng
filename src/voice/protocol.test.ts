import {
  CLONE_VOICE_ID,
  buildCloneBody,
  buildSynthesizeBody,
  buildTranscribeBody,
  decodeBase64,
  parseSynthesisPayload,
  parseTranscript,
  parseVoiceId,
  resolveCloudVoiceId,
  sanitizeVoicePrefix,
} from "./protocol.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(`${message}: ${String(actual)} !== ${String(expected)}`);
}

const transcript = parseTranscript({
  output: { choices: [{ message: { content: [{ text: "今天的待办" }] } }] },
});
assertEqual(transcript, "今天的待办", "array transcript");
assertEqual(parseTranscript({ choices: [{ message: { content: " 天气 " } }] }), "天气", "string transcript");

const voiceId = parseVoiceId({ output: { voice_id: "cosyvoice-v3-flash-asheng-1" } });
assertEqual(voiceId, "cosyvoice-v3-flash-asheng-1", "voice id");
let rejected = false;
try { parseVoiceId({ code: "InvalidParameter", message: "bad sample" }); } catch (error) {
  rejected = error instanceof Error && error.message.includes("bad sample");
}
assert(rejected, "clone error surfaces");

const sse = [
  "data: {\"output\":{\"audio\":{\"data\":\"YWJj\"}}}",
  "",
  "data: {\"output\":{\"audio\":{\"data\":\"ZGVm\",\"url\":\"https://dashscope-file.oss-cn-beijing.aliyuncs.com/a.mp3\"},\"finish_reason\":\"stop\"}}",
  "",
].join("\n");
const audio = parseSynthesisPayload(sse);
assertEqual(new TextDecoder().decode(audio.bytes), "abcdef", "sse audio chunks");
assert(audio.url.endsWith(".mp3"), "sse audio url");

let synthRejected = false;
try { parseSynthesisPayload("{\"code\":\"InvalidApiKey\",\"message\":\"Invalid API-key provided.\"}"); } catch (error) {
  synthRejected = error instanceof Error && error.message.includes("Invalid API-key");
}
assert(synthRejected, "json error without audio throws");
let thrown = false;
try { parseSynthesisPayload("data: {\"code\":\"Throttling\",\"message\":\"rate limit\"}\n\n"); } catch (error) {
  thrown = error instanceof Error && error.message.includes("rate limit");
}
assert(thrown, "sse error throws when no audio exists");

assertEqual(sanitizeVoicePrefix("贾维斯 Jarvis!"), "jarvis", "prefix keeps ascii");
assertEqual(sanitizeVoicePrefix("我的声音"), "asheng", "prefix fallback");
assertEqual(resolveCloudVoiceId({ cloudVoiceId: "longwan_v3", clonedVoiceId: "" }), "longwan_v3", "preset voice");
assertEqual(resolveCloudVoiceId({ cloudVoiceId: "missing", clonedVoiceId: "" }), "longanyang", "unknown preset falls back");
assertEqual(resolveCloudVoiceId({ cloudVoiceId: CLONE_VOICE_ID, clonedVoiceId: "clone-1" }), "clone-1", "clone voice");

const transcribe = buildTranscribeBody("data:audio/webm;base64,YQ==");
assertEqual(transcribe.model, "qwen3-asr-flash", "asr model");
assertEqual(transcribe.input.messages[0].content[0].audio, "data:audio/webm;base64,YQ==", "asr audio");
assertEqual("language" in transcribe.parameters.asr_options, false, "asr is not locked to Chinese");
const synth = buildSynthesizeBody("你好", "longanyang");
assertEqual(synth.model, "cosyvoice-v3-flash", "tts model");
assertEqual(synth.input.voice, "longanyang", "tts voice");
assertEqual(buildSynthesizeBody("Guangzhou has been nice and cool lately.", "clone-1").input.voice, "clone-1", "english uses the same voice id");
const clone = buildCloneBody("data:audio/wav;base64,YQ==", "asheng");
assertEqual(clone.input.action, "create_voice", "clone action");
assertEqual(clone.input.target_model, "cosyvoice-v3-flash", "clone target");
assertEqual(decodeBase64("YQ==")[0], 97, "base64 decode");

console.log("voice protocol checks passed");
