export type ModuleId = "todos" | "diary" | "notes" | "whiteboard" | "workflow" | "music" | "assistant" | "settings";
export type ThemeMode = "dark" | "light";
export type ThemeStyle = "tech" | "cyber" | "literary";

export type Todo = {
  id: number;
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  planDate: string;
  time: string;
  status: "action" | "waiting";
  waitingOn?: string;
  followUpAt?: string;
  followUpSent?: boolean;
  reminder?: string;
  reminderSent?: boolean;
  completed: boolean;
  completedAt?: string;
  importSourceKey?: string;
};

export type TimelineLinkSide = "top" | "right" | "bottom" | "left";
export type TimelineLinkPoint = { x: number; y: number };
export type TimelineLinkControl = { segment: number; point: TimelineLinkPoint };
export type TimelineLinkManual = { start: TimelineLinkPoint; end: TimelineLinkPoint; points: TimelineLinkPoint[]; base?: TimelineLinkPoint[]; controls?: TimelineLinkControl[] };
export type TimelineLink = { fromId: number; toId: number; fromSide?: TimelineLinkSide; toSide?: TimelineLinkSide; fromFixed?: boolean; toFixed?: boolean; style?: "solid" | "dashed"; route?: { x: number; y: number }; manual?: TimelineLinkManual };
const timelineLinkSides: TimelineLinkSide[] = ["top", "right", "bottom", "left"];
const validTimelinePoint = (value: unknown): value is TimelineLinkPoint => Boolean(value && typeof value === "object" && Number.isFinite((value as TimelineLinkPoint).x) && Number.isFinite((value as TimelineLinkPoint).y) && Math.abs((value as TimelineLinkPoint).x) < 10_000_000 && Math.abs((value as TimelineLinkPoint).y) < 10_000_000);

export function normalizeTimelineLinks(value: unknown): TimelineLink[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { fromId, toId, fromSide, toSide, fromFixed, toFixed, style, route, manual } = item as Partial<TimelineLink>;
    if (!Number.isSafeInteger(fromId) || !Number.isSafeInteger(toId) || fromId === toId) return [];
    const key = `${fromId}:${toId}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ fromId: fromId as number, toId: toId as number,
      ...(fromSide && timelineLinkSides.includes(fromSide) ? { fromSide } : {}),
      ...(toSide && timelineLinkSides.includes(toSide) ? { toSide } : {}),
      ...(typeof fromFixed === "boolean" ? { fromFixed } : {}),
      ...(typeof toFixed === "boolean" ? { toFixed } : {}),
      ...(style === "dashed" ? { style } : {}),
      ...(route && Number.isFinite(route.x) && Number.isFinite(route.y) ? { route: { x: Math.max(-4, Math.min(4, route.x)), y: Math.max(-4, Math.min(4, route.y)) } } : {}),
      ...(manual && validTimelinePoint(manual.start) && validTimelinePoint(manual.end) && Array.isArray(manual.points) && manual.points.length >= 2 && manual.points.length <= 256 && manual.points.every(validTimelinePoint) ? { manual: {
        start: manual.start, end: manual.end, points: manual.points,
        ...(Array.isArray(manual.base) && manual.base.length >= 2 && manual.base.length <= 256 && manual.base.every(validTimelinePoint)
          && Array.isArray(manual.controls) && manual.controls.length <= 32 && manual.controls.every((control) => Number.isInteger(control.segment) && control.segment >= 0 && control.segment < manual.base!.length - 1 && validTimelinePoint(control.point))
          ? { base: manual.base, controls: manual.controls } : {}),
      } } : {}) }];
  });
}

export type WeatherLocation = {
  label: string;
  latitude: number;
  longitude: number;
};

export type WeatherNow = {
  label: string;
  condition: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  weatherCode: number;
  updatedAt: string;
};

export type ReminderPayload = {
  id: number;
  kind: "focus" | "todo";
  title: string;
  description: string;
  createdAt: string;
  todoId?: number;
  manual?: boolean;
};

export type DiaryEntry = {
  content: string;
  mood: string;
  weather: string;
  temperature: string;
};

export type DiaryMap = Record<string, DiaryEntry>;

export type Note = {
  id: number;
  title: string;
  folder: string;
  content: string;
  updated: string;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  duration: number;
  color: string;
  path?: string;
  src?: string;
  sessionOnly?: boolean;
  mobileStored?: boolean;
};

export type MusicPlaylist = {
  id: string;
  name: string;
  trackIds: string[];
};

export type MusicPlayMode = "loop" | "repeat-one" | "shuffle";

export type BoardTool = "选择" | "画笔" | "文字" | "箭头" | "矩形" | "圆形" | "橡皮";

export type BoardElement = {
  id: string;
  type: "path" | "text" | "arrow" | "rect" | "ellipse";
  x: number;
  y: number;
  width?: number;
  height?: number;
  text?: string;
  color: string;
  strokeWidth: number;
  points?: Array<{ x: number; y: number }>;
};

export type Whiteboard = {
  id: string;
  title: string;
  elements: BoardElement[];
  updatedAt: string;
};

export type FlowNode = {
  id: string;
  type: "开始" | "步骤" | "判断" | "备注" | "结束";
  title: string;
  note: string;
  x: number;
  y: number;
};

export type FlowEdge = {
  id: string;
  source: string;
  target: string;
  isDefault?: boolean;
};

export type Workflow = {
  id: string;
  title: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  updatedAt: string;
};

export type FocusState = {
  mode: "focus" | "break";
  transitionMode: "auto" | "manual";
  awaitingTransition: boolean;
  running: boolean;
  remaining: number;
  endAt: number | null;
  completedSessions: number;
  focusMinutes: number;
};

export type VoiceEngine = "system" | "dashscope";

export type AssistantVoiceSettings = {
  engine: VoiceEngine;
  speakReplies: boolean;
  cloudVoiceId: string;
  clonedVoiceId: string;
  clonedVoiceLabel: string;
};

export type AppSettings = {
  notifications: boolean;
  reminderSound: boolean;
  trayWhenActive: boolean;
  rememberFloating: boolean;
  showOnboarding: boolean;
  displayName: string;
  textSize: "standard" | "comfortable" | "large";
  liveWeather: boolean;
  weatherLocation: WeatherLocation | null;
  companionEnabled: boolean;
  companionName: string;
  assistantName: string;
  voice: AssistantVoiceSettings;
};

export type AppSnapshot = {
  version: 8;
  themeMode: ThemeMode;
  themeStyle: ThemeStyle;
  todos: Todo[];
  timelineLinks: TimelineLink[];
  compactTodoIds?: number[];
  diaries: DiaryMap;
  notes: Note[];
  boards: Whiteboard[];
  workflows: Workflow[];
  tracks: Track[];
  musicPlaylists: MusicPlaylist[];
  activePlaylistId: string;
  musicPlayMode: MusicPlayMode;
  focus: FocusState;
  settings: AppSettings;
  updatedAt: string;
};

export const uid = (prefix: string) => prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
export const nowLabel = () => new Date().toISOString();
export const localDateKey = (date = new Date()) => date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");

export const initialTodos: Todo[] = [
  { id: 1, title: "整理今天最重要的三件事", description: "先完成重要且真正推动进度的事情", priority: "high", planDate: localDateKey(), time: "10:30", status: "action", completed: false },
  { id: 2, title: "整理本周笔记", description: "把零散想法归档到知识库", priority: "medium", planDate: localDateKey(), time: "14:00", status: "action", completed: false },
  { id: 3, title: "晚间复盘", description: "写下今天最值得记住的片段", priority: "low", planDate: localDateKey(), time: "21:30", status: "action", completed: false },
];

export const initialNotes: Note[] = [
  { id: 1, title: "个人知识系统", folder: "思考", content: "知识不是收集，而是建立连接。\n\n今天准备重新整理 [[项目构想]]，并把可以执行的部分拆进 [[本周计划]]。\n\n## 原则\n\n- 记录真正会再次使用的信息\n- 每篇笔记只表达一个主要观点\n- 用链接代替重复复制", updated: "刚刚" },
  { id: 2, title: "项目构想", folder: "项目", content: "把待办、日记、笔记、白板、工作流和音乐放在同一个安静的空间里。\n\n关联：[[个人知识系统]]", updated: "12 分钟前" },
  { id: 3, title: "本周计划", folder: "计划", content: "## 本周重点\n\n1. 明确核心需求\n2. 完成交互原型\n3. 建立本地数据层\n\n来自 [[个人知识系统]]", updated: "昨天" },
];

export const initialBoard: Whiteboard = {
  id: "board-default",
  title: "想法草稿 01",
  elements: [],
  updatedAt: nowLabel(),
};

const initialNodes: FlowNode[] = [
  { id: "start", type: "开始", title: "捕捉一个想法", note: "不评判，先记录", x: 7, y: 46 },
  { id: "context", type: "步骤", title: "整理上下文", note: "补充背景和目标", x: 29, y: 24 },
  { id: "decision", type: "判断", title: "值得现在做吗？", note: "成本与价值", x: 51, y: 46 },
  { id: "action", type: "步骤", title: "拆成下一步行动", note: "保持足够具体", x: 73, y: 23 },
  { id: "end", type: "结束", title: "进入待办", note: "选择时间开始", x: 74, y: 70 },
];

export const initialWorkflow: Workflow = {
  id: "workflow-default",
  title: "从灵感到行动",
  nodes: initialNodes,
  edges: [
    { id: "edge-1", source: "start", target: "context", isDefault: true },
    { id: "edge-2", source: "context", target: "decision", isDefault: true },
    { id: "edge-3", source: "decision", target: "action", isDefault: true },
    { id: "edge-4", source: "decision", target: "end" },
    { id: "edge-5", source: "action", target: "end", isDefault: true },
  ],
  updatedAt: nowLabel(),
};

export const initialFocus: FocusState = {
  mode: "focus",
  transitionMode: "manual",
  awaitingTransition: false,
  running: false,
  remaining: 25 * 60,
  endAt: null,
  completedSessions: 0,
  focusMinutes: 0,
};

export function normalizeTodos(value: unknown): Todo[] {
  if (!Array.isArray(value)) return initialTodos;
  const fallbackDate = localDateKey();
  return value.filter(Boolean).map((entry, index) => {
    const todo = entry as Partial<Todo>;
    const priority = todo.priority === "high" || todo.priority === "low" ? todo.priority : "medium";
    return {
      id: typeof todo.id === "number" ? todo.id : Date.now() + index,
      title: typeof todo.title === "string" ? todo.title : "未命名待办",
      description: typeof todo.description === "string" ? todo.description : "",
      priority,
      planDate: typeof todo.planDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(todo.planDate) ? todo.planDate : fallbackDate,
      time: typeof todo.time === "string" ? todo.time : "18:00",
      status: todo.status === "waiting" ? "waiting" as const : "action" as const,
      waitingOn: typeof todo.waitingOn === "string" && todo.waitingOn.trim() ? todo.waitingOn.trim() : undefined,
      followUpAt: typeof todo.followUpAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(todo.followUpAt) ? todo.followUpAt : undefined,
      followUpSent: Boolean(todo.followUpSent),
      reminder: typeof todo.reminder === "string" && todo.reminder ? todo.reminder : undefined,
      reminderSent: Boolean(todo.reminderSent),
      completed: Boolean(todo.completed),
      completedAt: typeof todo.completedAt === "string" && todo.completedAt ? todo.completedAt : undefined,
      importSourceKey: typeof todo.importSourceKey === "string" && todo.importSourceKey ? todo.importSourceKey : undefined,
    };
  });
}

export function setTodoCompletion(todo: Todo, completed: boolean): Todo {
  return { ...todo, completed, completedAt: completed ? new Date().toISOString() : undefined };
}

export function normalizeFocus(value: unknown): FocusState {
  const focus = value && typeof value === "object" ? value as Partial<FocusState> : {};
  return {
    mode: focus.mode === "break" ? "break" : "focus",
    transitionMode: focus.transitionMode === "auto" ? "auto" : "manual",
    awaitingTransition: Boolean(focus.awaitingTransition),
    running: Boolean(focus.running),
    remaining: typeof focus.remaining === "number" && Number.isFinite(focus.remaining) ? Math.max(0, focus.remaining) : 25 * 60,
    endAt: typeof focus.endAt === "number" && Number.isFinite(focus.endAt) ? focus.endAt : null,
    completedSessions: typeof focus.completedSessions === "number" ? focus.completedSessions : 0,
    focusMinutes: typeof focus.focusMinutes === "number" ? focus.focusMinutes : 0,
  };
}

export function completeFocusStage(current: FocusState, now = Date.now()) {
  const wasFocus = current.mode === "focus";
  const nextMode = wasFocus ? "break" : "focus";
  const nextDuration = nextMode === "focus" ? 25 * 60 : 5 * 60;
  const automatic = current.transitionMode === "auto";
  const title = wasFocus ? "专注完成" : "休息结束";
  const description = automatic
    ? wasFocus ? "提醒已送达，正在自动进入五分钟休息。" : "提醒已送达，正在自动开始下一轮专注。"
    : wasFocus ? "计时已停止，请确认后切换到休息。" : "休息结束，请确认后切换到下一轮专注。";
  const next: FocusState = automatic
    ? { ...current, mode: nextMode, running: true, endAt: now + nextDuration * 1000, remaining: nextDuration, awaitingTransition: false, completedSessions: current.completedSessions + (wasFocus ? 1 : 0), focusMinutes: current.focusMinutes + (wasFocus ? 25 : 0) }
    : { ...current, running: false, endAt: null, remaining: 0, awaitingTransition: true, completedSessions: current.completedSessions + (wasFocus ? 1 : 0), focusMinutes: current.focusMinutes + (wasFocus ? 25 : 0) };
  return { next, title, description, manual: !automatic };
}

export const defaultSettings: AppSettings = {
  notifications: true,
  reminderSound: true,
  trayWhenActive: true,
  rememberFloating: true,
  showOnboarding: true,
  displayName: "阿笙",
  textSize: "comfortable",
  liveWeather: false,
  weatherLocation: null,
  companionEnabled: false,
  companionName: "小栖",
  assistantName: "贾维斯",
  voice: {
    engine: "system",
    speakReplies: true,
    cloudVoiceId: "longanyang",
    clonedVoiceId: "",
    clonedVoiceLabel: "",
  },
};

export function normalizeSettings(value: unknown): AppSettings {
  const candidate = value && typeof value === "object" ? value as Partial<AppSettings> : {};
  const displayName = typeof candidate.displayName === "string" && candidate.displayName.trim()
    ? candidate.displayName.trim().slice(0, 16)
    : defaultSettings.displayName;
  const textSize = candidate.textSize === "standard" || candidate.textSize === "comfortable" || candidate.textSize === "large"
    ? candidate.textSize
    : defaultSettings.textSize;
  const companionName = typeof candidate.companionName === "string" && candidate.companionName.trim()
    ? candidate.companionName.trim().slice(0, 12)
    : defaultSettings.companionName;
  const assistantName = typeof candidate.assistantName === "string" && candidate.assistantName.trim()
    ? candidate.assistantName.trim().slice(0, 16)
    : defaultSettings.assistantName;
  const voice = normalizeVoice(candidate.voice);
  const location = candidate.weatherLocation && typeof candidate.weatherLocation === "object"
    && typeof candidate.weatherLocation.label === "string"
    && typeof candidate.weatherLocation.latitude === "number"
    && typeof candidate.weatherLocation.longitude === "number"
    ? candidate.weatherLocation
    : null;
  return {
    notifications: candidate.notifications ?? defaultSettings.notifications,
    reminderSound: candidate.reminderSound ?? defaultSettings.reminderSound,
    trayWhenActive: candidate.trayWhenActive ?? defaultSettings.trayWhenActive,
    rememberFloating: candidate.rememberFloating ?? defaultSettings.rememberFloating,
    showOnboarding: candidate.showOnboarding ?? defaultSettings.showOnboarding,
    displayName,
    textSize,
    liveWeather: candidate.liveWeather ?? Boolean(location),
    weatherLocation: location,
    companionEnabled: candidate.companionEnabled ?? defaultSettings.companionEnabled,
    companionName,
    assistantName,
    voice,
  };
}

function normalizeVoice(value: unknown): AssistantVoiceSettings {
  const voice = value && typeof value === "object" ? value as Partial<AssistantVoiceSettings> : {};
  const cloudVoiceId = typeof voice.cloudVoiceId === "string" && voice.cloudVoiceId.trim()
    ? voice.cloudVoiceId.trim().slice(0, 128)
    : defaultSettings.voice.cloudVoiceId;
  return {
    engine: voice.engine === "dashscope" ? "dashscope" : "system",
    speakReplies: voice.speakReplies !== false,
    cloudVoiceId,
    clonedVoiceId: typeof voice.clonedVoiceId === "string" ? voice.clonedVoiceId.trim().slice(0, 160) : "",
    clonedVoiceLabel: typeof voice.clonedVoiceLabel === "string" && voice.clonedVoiceLabel.trim()
      ? voice.clonedVoiceLabel.trim().slice(0, 16)
      : "",
  };
}

export function normalizeDiaries(value: unknown): DiaryMap {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([date, entry]) => {
    if (typeof entry === "string") return [date, { content: entry, mood: "", weather: "", temperature: "" }];
    const candidate = (entry ?? {}) as Partial<DiaryEntry>;
    return [date, {
      content: candidate.content ?? "",
      mood: candidate.mood ?? "",
      weather: candidate.weather ?? "",
      temperature: candidate.temperature ?? "",
    }];
  }));
}

export function normalizeTracks(value: unknown): Track[] {
  if (!Array.isArray(value)) return [];
  return value.filter(Boolean).map((track, index) => {
    const item = track as Partial<Track> & { id?: string | number; duration?: number | string };
    return {
      id: String(item.id ?? uid("track")),
      title: item.title ?? "未命名音乐",
      artist: item.artist ?? "本地音乐",
      duration: typeof item.duration === "number" ? item.duration : 0,
      color: item.color ?? ["#8c7cf7", "#57c8b3", "#e488a5", "#d6a568"][index % 4],
      path: item.path,
      src: item.src?.startsWith("blob:") ? undefined : item.src,
      sessionOnly: item.sessionOnly,
      mobileStored: item.mobileStored,
    };
  }).filter((track) => !track.sessionOnly && Boolean(track.path || track.src || track.mobileStored));
}

export function migrateWorkflows(value: unknown): Workflow[] {
  if (Array.isArray(value) && value.length && "nodes" in (value[0] as object)) return value as Workflow[];
  if (Array.isArray(value)) {
    const legacyNodes = value.map((node, index) => {
      const item = node as { id?: number; type?: FlowNode["type"]; title?: string; note?: string; x?: number; y?: number };
      return { id: String(item.id ?? index), type: item.type ?? "步骤", title: item.title ?? "节点", note: item.note ?? "", x: item.x ?? 20, y: item.y ?? 20 } as FlowNode;
    });
    return [{ ...initialWorkflow, nodes: legacyNodes }];
  }
  return [initialWorkflow];
}
