import { prefersEnglish } from "./chatProtocol.ts";

export type LocalReplyContext = {
  assistantName: string;
  remainingTitles: string[];
  weather: { label: string; condition: string; temperature: number; apparentTemperature: number; humidity: number } | null;
  focusRunning: boolean;
  focusMode: "focus" | "break";
};

export function localAssistantAnswer(raw: string, context: LocalReplyContext) {
  const text = raw.trim();
  if (!text) return null;
  const english = prefersEnglish(text);
  if (/天气|气温|温度|\bweather\b|\btemperature\b|\bforecast\b/i.test(text)) {
    if (!context.weather) return english ? "Weather is not connected yet. Turn it on in Settings and choose a place." : "天气还没有连接。你可以先在设置里开启实时天气并选择位置。";
    const temperature = Math.round(context.weather.temperature);
    const feels = Math.round(context.weather.apparentTemperature);
    return english
      ? `${context.weather.label} is ${context.weather.condition} now, ${temperature} degrees. It feels like ${feels}, and the humidity is ${context.weather.humidity} percent.`
      : `${context.weather.label}现在${context.weather.condition}，${temperature}度，体感${feels}度，湿度${context.weather.humidity}%。`;
  }
  if (isTodoQuestion(text)) {
    if (!context.remainingTitles.length) return english ? "Today's to-dos are all done. You can take a break." : "今天的待办已经全部完成，可以安心休息一下。";
    const preview = context.remainingTitles.slice(0, 3).join(english ? ", " : "、");
    return english
      ? `You still have ${context.remainingTitles.length} to-dos. Start with these: ${preview}.`
      : `今天还有 ${context.remainingTitles.length} 项待办。优先看这几项：${preview}。`;
  }
  if (/专注|番茄|计时|\bfocus\b|pomodoro|\btimer\b/i.test(text)) {
    if (context.focusRunning) {
      const stage = context.focusMode === "focus" ? (english ? "focus" : "专注") : (english ? "a break" : "休息");
      return english ? `The timer is running. This stage is ${stage}.` : `专注计时正在进行。当前阶段是${stage}。`;
    }
    return english ? "The focus timer is ready. Press start focus when you want to begin." : "我已经为你准备好专注计时，点击下方“开始专注”即可开始。";
  }
  if (/^(你好|您好|在吗|嗨|hi|hello)[!！。.~,\s]*$/i.test(text)) {
    return english ? `I'm here. ${context.assistantName} is ready.` : `我在。${context.assistantName}已就绪，今天也会安静地协助你。`;
  }
  return null;
}

function isTodoQuestion(text: string) {
  if (/待办|任务|要做的事|今日概览|\btodos?\b|\btasks?\b|to-do/i.test(text)) return true;
  return /今天/.test(text) && /安排|计划|要做|待办|任务/.test(text);
}
