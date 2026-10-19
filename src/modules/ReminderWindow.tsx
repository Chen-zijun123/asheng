import { useEffect, useState } from "react";
import { hideReminderWindow, openMainWindow, startWindowDrag } from "../desktop";
import { Icon } from "../Icon";
import { initialFocus, initialTodos, normalizeFocus, normalizeTodos, setTodoCompletion, type FocusState, type ReminderPayload, type ThemeMode, type ThemeStyle, type Todo } from "../models";
import { readStored, useStoredState } from "../storage";

function readReminder() {
  return readStored<ReminderPayload | null>("asheng-active-reminder", null);
}

export function ReminderWindow() {
  const [reminder, setReminder] = useState<ReminderPayload | null>(readReminder);
  const [todos, setTodos] = useStoredState<Todo[]>("asheng-todos-v2", initialTodos, normalizeTodos);
  const [, setFocus] = useStoredState<FocusState>("asheng-focus-v2", initialFocus, normalizeFocus);
  const [themeMode] = useStoredState<ThemeMode>("asheng-theme-mode", "dark");
  const [themeStyle] = useStoredState<ThemeStyle>("asheng-theme-style", "tech");

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.dataset.style = themeStyle;
  }, [themeMode, themeStyle]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === "asheng-active-reminder" && event.newValue) {
        try { setReminder(JSON.parse(event.newValue) as ReminderPayload); } catch { /* ignore incomplete external writes */ }
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const todo = reminder?.todoId ? todos.find((item) => item.id === reminder.todoId) : undefined;
  const close = () => void hideReminderWindow();
  const showMain = async () => { await openMainWindow(); await hideReminderWindow(); };
  const completeTodo = () => {
    if (!todo) return;
    setTodos((current) => current.map((item) => item.id === todo.id ? setTodoCompletion(item, !item.completed) : item));
    close();
  };
  const switchFocus = () => {
    setFocus((current) => {
      if (!current.awaitingTransition) return current;
      const mode = current.mode === "focus" ? "break" : "focus";
      return { ...current, mode, running: false, endAt: null, remaining: mode === "focus" ? 25 * 60 : 5 * 60, awaitingTransition: false };
    });
    close();
  };

  return <main className="reminder-window-shell">
    <section className="reminder-card">
      <header onPointerDown={(event) => { if (!(event.target as HTMLElement).closest("button")) void startWindowDrag(); }}>
        <span><i />ASHENG REMINDER</span>
        <button title="关闭提醒" onClick={close}><Icon name="close" size={16} /></button>
      </header>
      <div className="reminder-content">
        <div className="reminder-companion"><span /><img src="/companions/zijun-chibi-human-v1.png" alt="阿笙桌面伙伴" /></div>
        <div className="reminder-copy">
          <small>{reminder?.kind === "todo" ? todo?.status === "waiting" ? "该跟进反馈了" : "待办时间到了" : reminder?.manual ? "需要你的确认" : "番茄钟已切换"}</small>
          <h1>{reminder?.title ?? "该休息一下了"}</h1>
          <p>{reminder?.description ?? "把注意力从屏幕上移开片刻，再回来继续。"}</p>
          {todo && <div className="reminder-todo-meta"><span>{todo.status === "waiting" ? `下次跟进 ${todo.followUpAt?.replace("T", " ") ?? "未设置"}` : `${todo.planDate} · ${todo.time}`}</span>{todo.description && <b>{todo.description}</b>}</div>}
        </div>
      </div>
      <footer>
        <time>{new Date(reminder?.createdAt ?? Date.now()).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time>
        <div><button className="reminder-secondary" onClick={() => void showMain()}>打开阿笙</button>{todo && <button className="reminder-primary" onClick={completeTodo}>{todo.completed ? "恢复待办" : "标记完成"}</button>}{reminder?.kind === "focus" && reminder.manual && <button className="reminder-primary" onClick={switchFocus}>切换阶段</button>}{(!todo && !(reminder?.kind === "focus" && reminder.manual)) && <button className="reminder-primary" onClick={close}>知道了</button>}</div>
      </footer>
    </section>
  </main>;
}
