import { apiErrorMessage } from "../voice/protocol";
import { dashscopePost } from "../voice/cloud";
import { publicVoiceError } from "../voice/speak";
import { readChatSecretStatus } from "./chatSecrets";
import { buildChatBody, isChatAuthError, parseChatReply, type ChatTurn } from "./chatProtocol";

const MISSING_KEY = "还没有对话密钥。请打开设置，在「对话模型」里单独保存一把密钥。已经保存的语音密钥不会拿来聊天。待办、天气和专注仍然可以问。";

export async function completeChat(turns: ChatTurn[], assistantName: string) {
  const status = await readChatSecretStatus();
  if (!status.configured) throw new Error(MISSING_KEY);
  const response = await dashscopePost("chat", "/compatible-mode/v1/chat/completions", buildChatBody(turns, assistantName));
  const payload = parseJson(response.text);
  if (response.status >= 400) throw new Error(apiErrorMessage(payload) || `对话请求失败（${response.status}）`);
  const reply = parseChatReply(payload);
  if (!reply) throw new Error(apiErrorMessage(payload) || "对话模型没有返回内容");
  return reply;
}

export function chatFailureText(error: unknown) {
  const raw = publicVoiceError(error);
  if (raw.startsWith("还没有对话密钥")) return raw;
  if (isChatAuthError(raw)) {
    return "对话密钥无效，或没有通义千问的调用权限。请到设置的「对话模型」里重新保存。这和语音密钥是分开的。待办、天气和专注仍然可以问。";
  }
  if (/未配置对话密钥/.test(raw)) return MISSING_KEY;
  if (/无法连接|跨域|network|fetch/i.test(raw)) return "对话服务没有连上。请检查网络后再试。待办、天气和专注仍然可以问。";
  return `对话没有完成。${raw} 待办、天气和专注仍然可以问。`;
}

function parseJson(text: string): unknown {
  try { return JSON.parse(text) as unknown; } catch { return null; }
}
