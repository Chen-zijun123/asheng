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
  if (/天气|气温|温度/.test(text)) {
    return context.weather
      ? `${context.weather.label}现在${context.weather.condition}，${Math.round(context.weather.temperature)}度，体感${Math.round(context.weather.apparentTemperature)}度，湿度${context.weather.humidity}%。`
      : "天气还没有连接。你可以先在设置里开启实时天气并选择位置。";
  }
  if (isTodoQuestion(text)) {
    return context.remainingTitles.length
      ? `今天还有 ${context.remainingTitles.length} 项待办。优先看这几项：${context.remainingTitles.slice(0, 3).join("、")}。`
      : "今天的待办已经全部完成，可以安心休息一下。";
  }
  if (/专注|番茄|计时/.test(text)) {
    return context.focusRunning
      ? `专注计时正在进行。当前阶段是${context.focusMode === "focus" ? "专注" : "休息"}。`
      : "我已经为你准备好专注计时，点击下方“开始专注”即可开始。";
  }
  if (/^(你好|您好|在吗|嗨|hi|hello)[!！。.~,\s]*$/i.test(text)) {
    return `我在。${context.assistantName}已就绪，今天也会安静地协助你。`;
  }
  return null;
}

function isTodoQuestion(text: string) {
  if (/待办|任务|要做的事|今日概览/.test(text)) return true;
  return /今天/.test(text) && /安排|计划|要做|待办|任务/.test(text);
}
