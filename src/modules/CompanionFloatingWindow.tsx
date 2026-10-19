import { FormEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { hideCompanionWindow, openMainWindow, setCompanionExpanded, startWindowDrag } from "../desktop";
import { Icon } from "../Icon";
import { defaultSettings, initialTodos, normalizeSettings, normalizeTodos, type AppSettings, type ThemeMode, type ThemeStyle, type Todo } from "../models";
import { useStoredState } from "../storage";

type PetMood = "idle" | "wave" | "happy" | "thinking";

function localDateKey() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function CompanionFloatingWindow() {
  const [settings] = useStoredState<AppSettings>("asheng-settings-v2", defaultSettings, normalizeSettings);
  const [todos, setTodos] = useStoredState<Todo[]>("asheng-todos-v2", initialTodos, normalizeTodos);
  const [themeMode] = useStoredState<ThemeMode>("asheng-theme-mode", "dark");
  const [themeStyle] = useStoredState<ThemeStyle>("asheng-theme-style", "tech");
  const [expanded, setExpanded] = useState(false);
  const [mood, setMood] = useState<PetMood>("idle");
  const [input, setInput] = useState("");
  const [reply, setReply] = useState("点点我，就能一起看看今天。");
  const pointerRef = useRef<{ x: number; y: number; dragging: boolean } | null>(null);
  const today = localDateKey();
  const todayTodos = useMemo(() => todos.filter((todo) => todo.planDate === today), [todos, today]);
  const remaining = todayTodos.filter((todo) => !todo.completed);

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.dataset.style = themeStyle;
  }, [themeMode, themeStyle]);

  useEffect(() => { void setCompanionExpanded(false); }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const moods: PetMood[] = ["idle", "wave", "happy", "thinking"];
      setMood(moods[Math.floor(Math.random() * moods.length)]);
    }, 8_000);
    return () => window.clearInterval(timer);
  }, []);

  const toggle = async () => {
    const next = !expanded;
    setExpanded(next);
    setMood(next ? "happy" : "idle");
    setReply(remaining.length ? `今天还有 ${remaining.length} 件事，我们挑一件先开始。` : "今天已经没有未完成的待办啦。");
    await setCompanionExpanded(next);
  };

  const beginCharacterGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pointerRef.current = { x: event.clientX, y: event.clientY, dragging: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveCharacterGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = pointerRef.current;
    if (!start || start.dragging || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 7) return;
    start.dragging = true;
    void startWindowDrag();
  };

  const finishCharacterGesture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const dragged = pointerRef.current?.dragging;
    pointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!dragged) void toggle();
  };

  const answer = (event: FormEvent) => {
    event.preventDefault();
    const question = input.trim();
    if (!question) return;
    if (/待办|任务|今天/.test(question)) setReply(remaining.length ? `还剩 ${remaining.length} 项。先做“${remaining[0]?.title}”怎么样？` : "今天的待办都完成了，休息一下也很好。");
    else if (/你好|在吗|陪我/.test(question)) setReply("我在。你做你的事，我就在桌面边上陪着。");
    else if (/累|难过|烦/.test(question)) setReply("先慢一点也没关系。深呼吸一下，我们只处理眼前最小的一步。");
    else setReply("我现在先会陪你看待办和安排节奏。更复杂的事情，可以打开阿笙里的智能助手。");
    setMood(/累|难过|烦/.test(question) ? "thinking" : "wave");
    setInput("");
  };

  return <main className={`companion-window-root pet-${mood} ${expanded ? "is-expanded" : "is-compact"}`}>
    {expanded && <section className="desktop-pet-popover" aria-label={`${settings.companionName}的今日卡片`}>
      <header><div><small>YOUR DESKTOP FRIEND</small><strong>{settings.companionName}</strong></div><button title="关闭桌宠" onClick={() => void hideCompanionWindow()}><Icon name="close" size={15} /></button></header>
      <p className="desktop-pet-reply">{reply}</p>
      <div className="desktop-pet-todos">
        <span>今天 · {remaining.length} 项未完成</span>
        {todayTodos.length ? todayTodos.slice(0, 5).map((todo) => <button key={todo.id} className={todo.completed ? "done" : ""} onClick={() => setTodos((current) => current.map((item) => item.id === todo.id ? { ...item, completed: !item.completed, completedAt: !item.completed ? new Date().toISOString() : undefined } : item))}><i>{todo.completed ? "✓" : ""}</i><b>{todo.title}</b><time>{todo.time || "全天"}</time></button>) : <em>今天还没有安排，给自己留一点自由时间。</em>}
      </div>
      <form onSubmit={answer}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder={`和${settings.companionName}说句话…`} /><button aria-label="发送"><Icon name="chevron" size={14} /></button></form>
      <footer><button onClick={() => void openMainWindow()}>打开阿笙</button><span>按住人物拖动 · 始终置顶</span></footer>
    </section>}
    <button className="desktop-pet-character" aria-label={expanded ? "收起今日卡片；拖动人物可移动灵宠" : "打开今日卡片；拖动人物可移动灵宠"} title="单击互动 · 按住拖动" onPointerDown={beginCharacterGesture} onPointerMove={moveCharacterGesture} onPointerUp={finishCharacterGesture} onPointerCancel={(event) => { pointerRef.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}>
      <span className="desktop-pet-aura" /><img src="/companions/zijun-chibi-human-v1.png" alt={settings.companionName} draggable={false} /><i className="desktop-pet-shadow" /><b className="desktop-pet-emote">{mood === "wave" ? "嗨" : mood === "happy" ? "✦" : mood === "thinking" ? "…" : ""}</b>
    </button>
  </main>;
}
