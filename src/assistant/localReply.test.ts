import { localAssistantAnswer, type LocalReplyContext } from "./localReply.ts";

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(`${message}: ${String(actual)} !== ${String(expected)}`);
}

const context: LocalReplyContext = {
  assistantName: "贾维斯",
  remainingTitles: ["整理今天最重要的三件事", "整理本周笔记"],
  weather: { label: "杭州", condition: "多云", temperature: 18.2, apparentTemperature: 17.4, humidity: 60 },
  focusRunning: false,
  focusMode: "focus",
};

const todo = localAssistantAnswer("今天的待办", context);
if (!todo?.includes("2 项待办")) throw new Error("todo question should read local todos");
if (localAssistantAnswer("今天心情怎么样", context) !== null) throw new Error("open question should not be captured as todos");
if (!localAssistantAnswer("今天天气怎么样", context)?.includes("杭州")) throw new Error("weather stays local");
assertEqual(localAssistantAnswer("你好", context)?.includes("贾维斯"), true, "plain greeting stays local");
if (localAssistantAnswer("你好，帮我写一首短诗", context) !== null) throw new Error("greeting plus a request should go to chat");
if (localAssistantAnswer("用英语说吧", context) !== null) throw new Error("language switch should go to chat with history");
if (!localAssistantAnswer("What's the weather?", context)?.includes("degrees")) throw new Error("english weather stays on local data");
if (!localAssistantAnswer("开始专注", context)?.includes("开始专注")) throw new Error("focus stays local");

console.log("local reply checks passed");
