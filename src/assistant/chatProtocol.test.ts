import { buildChatBody, isChatAuthError, parseChatReply, prefersEnglish } from "./chatProtocol.ts";

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(`${message}: ${String(actual)} !== ${String(expected)}`);
}

assertEqual(parseChatReply({ choices: [{ message: { content: " 好的，我们慢慢说。 " } }] }), "好的，我们慢慢说。", "openai content");
assertEqual(parseChatReply({ output: { choices: [{ message: { content: [{ text: "今天适合散步。" }] } }] } }), "今天适合散步。", "dashscope content");
assertEqual(parseChatReply({ code: "InvalidApiKey", message: "bad" }), "", "error payload has no reply");
if (!isChatAuthError("invalid_api_key: Incorrect API key provided.")) throw new Error("aliyun invalid key should be recognized");
if (isChatAuthError("对话服务没有连上")) throw new Error("network text is not an auth error");

const body = buildChatBody([
  { role: "assistant", text: "系统已就绪。你可以问我。" },
  { role: "user", text: "帮我起个周末计划" },
], "贾维斯");
assertEqual(body.model, "qwen-plus", "chat model");
assertEqual(body.messages[0].role, "system", "system prompt first");
assertEqual(body.messages.length, 2, "welcome line is not sent");
assertEqual(body.messages[1].content, "帮我起个周末计划", "user turn kept");
if (!body.messages[0].content.includes("贾维斯")) throw new Error("assistant name is in the prompt");
if (!body.messages[0].content.includes("英文")) throw new Error("prompt should allow English replies");
if (!prefersEnglish("嗯，用英语说吧。")) throw new Error("switch-to-english request");
if (prefersEnglish("广州最近天气怎么样？")) throw new Error("chinese question stays chinese");
if (!prefersEnglish("Please say that in English.")) throw new Error("english question");

console.log("chat protocol checks passed");
