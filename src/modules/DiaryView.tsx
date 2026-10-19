import { Dispatch, SetStateAction, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { setTodoCompletion, type DiaryEntry, type DiaryMap, type Todo } from "../models";

const moods = ["愉快", "平静", "充实", "疲惫", "低落", "焦虑"];
const moodEmoji: Record<string, string> = { 愉快: "☀", 平静: "◌", 充实: "✦", 疲惫: "☾", 低落: "☂", 焦虑: "≈" };
const weathers = ["晴", "多云", "阴", "雨", "雪", "雾"];
const weatherEmoji: Record<string, string> = { 晴: "☀", 多云: "⛅", 阴: "☁", 雨: "☂", 雪: "❄", 雾: "≋" };
const emptyEntry: DiaryEntry = { content: "", mood: "", weather: "", temperature: "" };
const todoDate = (todo: Todo) => todo.status === "waiting" ? todo.followUpAt?.slice(0, 10) : todo.planDate;
const todoTime = (todo: Todo) => todo.status === "waiting" ? todo.followUpAt?.slice(11, 16) ?? "" : todo.time;

export function DiaryView({ diaries, setDiaries, todos, setTodos, onOpenTodos }: { diaries: DiaryMap; setDiaries: Dispatch<SetStateAction<DiaryMap>>; todos: Todo[]; setTodos: Dispatch<SetStateAction<Todo[]>>; onOpenTodos: () => void }) {
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0"));
  const [view, setView] = useState<"diary" | "todos">("diary");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const entry = diaries[selected] ?? emptyEntry;
  const days = useMemo(() => {
    const firstDay = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
    const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return [...Array(firstDay).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  }, [cursor]);
  const selectedDate = new Date(selected + "T12:00:00");
  const selectedTodos = useMemo(() => todos.filter((todo) => todoDate(todo) === selected).sort((a, b) => todoTime(a).localeCompare(todoTime(b))), [todos, selected]);
  const completedTodos = selectedTodos.filter((todo) => todo.completed).length;
  const keyFor = (day: number) => cursor.getFullYear() + "-" + String(cursor.getMonth() + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  const update = (patch: Partial<DiaryEntry>) => setDiaries((current) => ({ ...current, [selected]: { ...(current[selected] ?? emptyEntry), ...patch } }));

  const format = (before: string, after = before) => {
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const next = entry.content.slice(0, start) + before + entry.content.slice(start, end) + after + entry.content.slice(end);
    update({ content: next });
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(start + before.length, end + before.length); });
  };

  return <div className="diary-layout page-grid">
    <section className="calendar-panel panel">
      <div className="calendar-head"><button className="icon-button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><Icon name="back" /></button><div><span>{cursor.getFullYear()}</span><strong>{cursor.toLocaleDateString("zh-CN", { month: "long" })}</strong></div><button className="icon-button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><Icon name="chevron" /></button></div>
      <div className="weekdays">{["日", "一", "二", "三", "四", "五", "六"].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid">{days.map((day, index) => {
        if (day === null) return <span key={"blank-" + index} />;
        const date = keyFor(day);
        const dayTodos = todos.filter((todo) => todoDate(todo) === date);
        const dayDone = dayTodos.filter((todo) => todo.completed).length;
        const classes = [selected === date ? "selected" : "", diaries[date]?.content ? "has-entry" : "", dayTodos.length ? "has-todos" : "", dayTodos.length > 0 && dayDone === dayTodos.length ? "todos-done" : ""].filter(Boolean).join(" ");
        return <button key={day} className={classes} onClick={() => setSelected(date)}><b>{day}</b><small>{diaries[date]?.mood ? moodEmoji[diaries[date].mood] : diaries[date]?.weather ? weatherEmoji[diaries[date].weather] : ""}</small>{dayTodos.length > 0 && <i title={`${dayDone} 项已完成，共 ${dayTodos.length} 项`}>{dayDone}/{dayTodos.length}</i>}</button>;
      })}</div>
      <div className="calendar-legend"><span><i className="diary-dot" />有日记</span><span><i className="todo-dot" />有待办</span><span><i className="done-dot" />全部完成</span></div>
      <div className="calendar-quote"><Icon name="spark" size={16} /><p>点开一天，在日记和待办之间自由查看。</p></div>
    </section>
    <section className={"diary-editor panel diary-view-" + view}>
      <div className="editor-heading"><div><span className="eyebrow">DAILY OVERVIEW</span><h2>{selectedDate.toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" })}</h2></div><div className="diary-heading-actions"><div className="daily-view-tabs"><button className={view === "diary" ? "active" : ""} onClick={() => setView("diary")}><Icon name="note" size={14} />当天日记</button><button className={view === "todos" ? "active" : ""} onClick={() => setView("todos")}><Icon name="check" size={14} />当天待办<em>{selectedTodos.length}</em></button></div>{view === "diary" ? <span className="saved-badge">自动保存</span> : <span className="saved-badge">{completedTodos}/{selectedTodos.length} 已完成</span>}</div></div>
      {view === "diary" ? <>
        <div className="diary-meta">
          <div><span><Icon name="heart" size={15} />当天的心情</span><div className="chip-picker">{moods.map((mood) => <button key={mood} className={entry.mood === mood ? "active" : ""} onClick={() => update({ mood: entry.mood === mood ? "" : mood })}><b>{moodEmoji[mood]}</b>{mood}</button>)}</div></div>
          <div><span><Icon name="weather" size={16} />当天的天气</span><div className="chip-picker">{weathers.map((weather) => <button key={weather} className={entry.weather === weather ? "active" : ""} onClick={() => update({ weather: entry.weather === weather ? "" : weather })}>{weatherEmoji[weather]} {weather}</button>)}<input value={entry.temperature} onChange={(event) => update({ temperature: event.target.value })} placeholder="温度，如 26°C" /></div></div>
        </div>
        <div className="editor-toolbar"><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("# ", "")}>H1</button><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("**")}><b>B</b></button><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("*")}><i>I</i></button><span /><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("> ", "")}>引用</button><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("- ", "")}>列表</button><button onMouseDown={(event) => event.preventDefault()} onClick={() => format("[[", "]] ")}><Icon name="link" size={15} /></button></div>
        <textarea ref={areaRef} className="journal-area" value={entry.content} onChange={(event) => update({ content: event.target.value })} placeholder="今天发生了什么？此刻你在想什么？" />
        <div className="writing-footer"><span>{entry.content.length} 字</span><span>{entry.mood || "未记录心情"} · {entry.weather || "未记录天气"}{entry.temperature ? " · " + entry.temperature : ""}</span></div>
      </> : <div className="day-todo-overview">
        <div className="day-todo-summary"><div><span className="eyebrow">DAILY TASKS</span><strong>{selectedTodos.length ? `${completedTodos} 项完成，${selectedTodos.length - completedTodos} 项待处理` : "这一天还没有待办"}</strong></div><i><b style={{ width: Math.round(completedTodos / Math.max(1, selectedTodos.length) * 100) + "%" }} /></i></div>
        <div className="day-todo-list">{selectedTodos.map((todo) => <article className={todo.completed ? "completed" : ""} key={todo.id}><button className="check-box" aria-label={todo.completed ? "标记为未完成" : "标记为已完成"} onClick={() => setTodos((current) => current.map((item) => item.id === todo.id ? setTodoCompletion(item, !item.completed) : item))}>{todo.completed && <Icon name="check" size={14} />}</button><div><strong>{todo.title}</strong><p>{todo.description || "暂无说明"}</p><span><i className={"priority " + todo.priority}>{todo.priority === "high" ? "高" : todo.priority === "medium" ? "中" : "低"}</i><time>{todoTime(todo)}</time>{todo.status === "waiting" ? <em>等待{todo.waitingOn ? ` ${todo.waitingOn}` : "反馈"}</em> : todo.reminder && <em>有提醒</em>}{todo.completedAt && <em>完成于 {new Date(todo.completedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</em>}</span></div><b>{todo.completed ? "已完成" : todo.status === "waiting" ? "待跟进" : "未完成"}</b></article>)}</div>
        {!selectedTodos.length && <div className="day-todo-empty"><span className="calendar-empty-orb"><Icon name="check" size={24} /></span><strong>把这一天留给真正重要的事</strong><p>前往待办页面新建事项，并选择这个日期。</p><button className="primary-button" onClick={onOpenTodos}>前往新建待办</button></div>}
      </div>}
    </section>
  </div>;
}
