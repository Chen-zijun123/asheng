export const CHAT_MODEL = "qwen-plus";

export type ChatTurn = { role: "user" | "assistant"; text: string };

export function prefersEnglish(text: string) {
  if (/用英语|用英文|英语说|英文说|说英语|说英文|in english|speak english|switch to english/i.test(text)) return true;
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const han = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  return letters >= 3 && letters > han;
}

export function buildChatBody(turns: ChatTurn[], assistantName: string) {
  const history = turns
    .filter((turn) => turn.text.trim() && !turn.text.startsWith("系统已就绪") && !turn.text.startsWith("还没有对话密钥") && !turn.text.startsWith("对话密钥无效") && !turn.text.startsWith("对话服务没有连上") && !turn.text.startsWith("对话没有完成"))
    .slice(-8)
    .map((turn) => ({ role: turn.role, content: turn.text.trim().slice(0, 2000) }));
  return {
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: `你是阿笙里的助手，名字是「${assistantName || "贾维斯"}」。语气平静，适合朗读，尽量控制在三句话以内。跟随用户最新一句：中文就用简体中文回答；英文，或用户要求用英语（例如「用英语说吧」），就用英文回答。如果用户是让你把上一句改成英语，就用英文把上一句的意思再说一遍。不要编造用户的待办、天气或专注计时。` },
      ...history,
    ],
  };
}

export function isChatAuthError(message: string) {
  return /invalid[_\s-]?api[_\s-]?key|incorrect api key|unauthorized|\b401\b|\b403\b/i.test(message);
}

export function parseChatReply(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as { choices?: unknown; output?: { choices?: unknown; text?: unknown } };
  const choices = Array.isArray(record.choices) ? record.choices : Array.isArray(record.output?.choices) ? record.output.choices : [];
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
  return typeof record.output?.text === "string" ? record.output.text.trim() : "";
}
