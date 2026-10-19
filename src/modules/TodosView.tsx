import { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { setTodoCompletion, type FocusState, type TimelineLink, type Todo } from "../models";
import { localDateKey } from "../models";
import { downloadText, formatClock } from "../utils";
import { AppFormDialog } from "../components/AppDialog";
import { ThemedDatePicker } from "../components/ThemedDatePicker";
import { TodoTimeline } from "./TodoTimeline";
import { parseMarkdownTodos, type MarkdownTodoCandidate, type MarkdownTodoIssue } from "./markdownTodoImport";
import markdownTemplate from "../assets/待办导入模板.md?raw";

type Props = {
  todos: Todo[];
  setTodos: Dispatch<SetStateAction<Todo[]>>;
  timelineLinks: TimelineLink[];
  setTimelineLinks: Dispatch<SetStateAction<TimelineLink[]>>;
  compactTodoIds: number[];
  setCompactTodoIds: Dispatch<SetStateAction<number[]>>;
  focus: FocusState;
  seconds: number;
  onToggleFocus: () => void;
  onSetMode: (mode: "focus" | "break") => void;
  onTransitionMode: (mode: "auto" | "manual") => void;
  onOpenFloating: () => void;
};

export function TodosView({ todos, setTodos, timelineLinks, setTimelineLinks, compactTodoIds, setCompactTodoIds, focus, seconds, onToggleFocus, onSetMode, onTransitionMode, onOpenFloating }: Props) {
  const [filter, setFilter] = useState<"all" | "today" | "upcoming" | "waiting" | "done" | "date">("today");
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()));
  const [view, setView] = useState<"list" | "timeline">(() => new URLSearchParams(window.location.search).get("view") === "timeline" ? "timeline" : "list");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [draftStatus, setDraftStatus] = useState<Todo["status"]>("action");
  const [newTodoDate, setNewTodoDate] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{ files: string[]; items: MarkdownTodoCandidate[]; issues: MarkdownTodoIssue[] } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [clockMinute, setClockMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => { const timer = window.setInterval(() => setClockMinute(Math.floor(Date.now() / 60_000)), 15_000); return () => window.clearInterval(timer); }, []);
  const focusMotto = useMemo(() => ["PAY ATTENTION, ON PURPOSE.", "STAY WITH WHAT MATTERS.", "MAKE SPACE FOR THE ESSENTIAL.", "DEEP WORK, QUIET MIND.", "把时间交给真正重要的事。"] [Math.floor(Math.random() * 5)], []);
  const nowMs = clockMinute * 60_000;
  const todayKey = localDateKey(new Date(nowMs));
  const visible = useMemo(() => {
    const matches = todos.filter((todo) => {
      if (filter === "all") return true;
      if (filter === "date") return (todo.status === "waiting" ? todo.followUpAt?.slice(0, 10) : todo.planDate) === selectedDate;
      if (filter === "done") return todo.completed;
      if (filter === "waiting") return !todo.completed && todo.status === "waiting";
      if (filter === "today") return !todo.completed && todo.status === "action" && todo.planDate <= todayKey;
      return !todo.completed && todo.status === "action" && todo.planDate > todayKey;
    });
    return filter === "date" || filter === "all" ? matches.sort((a, b) => (a.status === "waiting" ? a.followUpAt ?? "" : `${a.planDate}T${a.time}`).localeCompare(b.status === "waiting" ? b.followUpAt ?? "" : `${b.planDate}T${b.time}`) || a.id - b.id) : matches;
  }, [todos, filter, todayKey, selectedDate]);
  const completed = todos.filter((todo) => todo.completed).length;
  const progress = Math.round(completed / Math.max(1, todos.length) * 100);
  const waitingCount = todos.filter((todo) => !todo.completed && todo.status === "waiting").length;

  const openEditor = (todo: Todo | null, status: Todo["status"] = todo?.status ?? "action", date?: string) => { setEditing(todo); setDraftStatus(status); setNewTodoDate(todo ? null : date ?? null); setAdding(true); };
  const markComplete = (todo: Todo) => setTodos((current) => current.map((item) => item.id === todo.id ? setTodoCompletion(item, !item.completed) : item));
  const receivedFeedback = (todo: Todo) => setTodos((current) => current.map((item) => item.id === todo.id ? { ...item, status: "action", planDate: todayKey, time: "18:00", waitingOn: undefined, followUpAt: undefined, followUpSent: false } : item));
  const deleteTodo = useCallback((todo: Todo) => {
    setTodos((current) => current.filter((item) => item.id !== todo.id));
    setTimelineLinks((current) => current.filter((link) => link.fromId !== todo.id && link.toId !== todo.id));
    setCompactTodoIds((current) => current.filter((id) => id !== todo.id));
  }, [setTodos, setTimelineLinks, setCompactTodoIds]);

  const saveTodo = (data: Record<string, string>) => {
    const title = data.title.trim();
    if (!title) return;
    const status: Todo["status"] = data.status === "waiting" ? "waiting" : "action";
    const followUpAt = status === "waiting" ? data.followUpAt || undefined : undefined;
    const changes = {
      title, description: data.description.trim(), priority: data.priority as Todo["priority"], status,
      planDate: data.planDate || editing?.planDate || newTodoDate || todayKey,
      time: data.time || editing?.time || "18:00",
      waitingOn: status === "waiting" ? data.waitingOn?.trim() || undefined : undefined,
      followUpAt,
      followUpSent: status === "waiting" && editing?.status === "waiting" && editing.followUpAt === followUpAt ? editing.followUpSent : false,
      reminder: status === "action" ? data.reminder || undefined : undefined,
      reminderSent: status === "action" && editing?.status === "action" && editing.reminder === data.reminder ? editing.reminderSent : false,
    };
    if (editing) setTodos((current) => current.map((todo) => todo.id === editing.id ? { ...todo, ...changes } : todo));
    else setTodos((current) => [...current, { id: Date.now(), ...changes, completed: false }]);
    setAdding(false);
    setEditing(null);
    setNewTodoDate(null);
  };

  const prepareMarkdownImport = async (files: File[]) => {
    if (!files.length) return;
    const items: MarkdownTodoCandidate[] = [];
    const issues: MarkdownTodoIssue[] = [];
    for (const file of files) {
      if (!/\.md$/i.test(file.name)) { issues.push({ sourceFile: file.name, sourceLine: 0, reason: "仅支持 .md 文件" }); continue; }
      if (file.size > 5 * 1024 * 1024) { issues.push({ sourceFile: file.name, sourceLine: 0, reason: "文件超过 5 MB，请拆分后导入" }); continue; }
      try {
        const result = parseMarkdownTodos(file.name, await file.text());
        items.push(...result.items);
        issues.push(...result.issues);
        if (!result.checkboxCount) issues.push({ sourceFile: file.name, sourceLine: 0, reason: "未找到复选框待办，请参考模板" });
      } catch { issues.push({ sourceFile: file.name, sourceLine: 0, reason: "文件读取失败" }); }
    }
    setImportPreview({ files: files.map((file) => file.name), items, issues });
  };
  const importableItems = useMemo(() => {
    if (!importPreview) return [];
    const known = new Set(todos.map((todo) => todo.importSourceKey).filter(Boolean));
    return importPreview.items.filter((item) => {
      if (known.has(item.importSourceKey)) return false;
      known.add(item.importSourceKey);
      return true;
    });
  }, [importPreview, todos]);
  const confirmMarkdownImport = () => {
    if (importableItems.length) {
      setTodos((current) => {
        const known = new Set(current.map((todo) => todo.importSourceKey).filter(Boolean));
        let nextId = current.reduce((largest, todo) => Math.max(largest, todo.id), Date.now());
        const added: Todo[] = importableItems.flatMap(({ sourceFile: _sourceFile, sourceLine: _sourceLine, ...item }) => {
          if (known.has(item.importSourceKey)) return [];
          known.add(item.importSourceKey);
          return [{ ...item, id: ++nextId }];
        });
        return added.length ? [...current, ...added] : current;
      });
      setFilter("all");
      setView("list");
    }
    setImportPreview(null);
  };

  return (
    <div className={"todos-page page-grid " + (view === "timeline" ? "timeline-page" : "")}>
      <section className="todo-column">
        <div className="section-heading">
          <div><span className="eyebrow">FOCUS LIST</span><h2>{focusMotto}</h2></div>
          <div className="heading-actions"><button className="secondary-button" onClick={onOpenFloating}><Icon name="expand" size={16} />打开悬浮窗</button><button className="primary-button" onClick={() => openEditor(null)}><Icon name="plus" size={16} />新建待办</button></div>
        </div>
        <div className="todo-view-row"><div className="todo-view-switch"><button className={view === "list" ? "active" : ""} onClick={() => setView("list")}>清单</button><button className={view === "timeline" ? "active" : ""} onClick={() => setView("timeline")}>时间轴</button></div>{view === "list" && <div className="todo-import-tools"><button type="button" onClick={() => downloadText("阿笙-待办导入模板.md", markdownTemplate)}>下载模板</button><button type="button" className="todo-import-trigger" onClick={() => importInputRef.current?.click()}><Icon name="note" size={13} />导入 MD</button><input ref={importInputRef} type="file" accept=".md,text/markdown" multiple hidden onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void prepareMarkdownImport(files); }} /></div>}</div>
        {view === "list" && <><div className="filter-row">
          <div>{(["all", "today", "upcoming", "waiting", "done"] as const).map((id) => <button key={id} className={filter === id ? "active" : ""} onClick={() => setFilter(id)}>{id === "all" ? "全部" : id === "today" ? "今天与逾期" : id === "upcoming" ? "即将到来" : id === "waiting" ? `等待反馈 ${waitingCount}` : "已完成"}</button>)}<div className={"todo-date-filter" + (filter === "date" ? " active" : "")}><span>指定日期</span><ThemedDatePicker ariaLabel="查看指定日期的待办" value={selectedDate} onFocus={() => setFilter("date")} onChange={(date) => { setSelectedDate(date); setFilter("date"); }} /></div></div>
          <div className="progress-summary"><strong>{progress}%</strong><span>总体进度</span><i><b style={{ width: progress + "%" }} /></i></div>
        </div>
        <div className="todo-list">
          {visible.map((todo) => <article className={"todo-card panel " + (todo.completed ? "completed" : "")} key={todo.id}>
            <button className="check-box" aria-label="切换完成状态" onClick={() => markComplete(todo)}>{todo.completed && <Icon name="check" size={14} />}</button>
            <div className="todo-copy"><strong>{todo.title}</strong><p>{todo.description || "暂无描述"}</p><div><span className={"priority " + todo.priority}>{todo.priority === "high" ? "高" : todo.priority === "medium" ? "中" : "低"}</span>{todo.status === "waiting" ? <><span className="todo-waiting-tag">等待反馈{todo.waitingOn ? ` · ${todo.waitingOn}` : ""}</span><span className={!todo.followUpAt || new Date(todo.followUpAt).getTime() < nowMs ? "todo-date overdue" : "todo-date"}>{todo.followUpAt ? `跟进 ${new Date(todo.followUpAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : "未设跟进时间"}</span></> : <><span className={todo.planDate < todayKey && !todo.completed ? "todo-date overdue" : "todo-date"}>{new Date(todo.planDate + "T12:00:00").toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</span><time>{todo.time}</time>{todo.reminder && <span>提醒 {new Date(todo.reminder).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}</>}{todo.completedAt && <span>完成 {new Date(todo.completedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}</div></div>
            <div className="card-actions"><button title="修改" onClick={() => openEditor(todo)}><Icon name="edit" size={16} /></button><button title="删除" onClick={() => deleteTodo(todo)}><Icon name="trash" size={16} /></button></div>
          </article>)}
          {!visible.length && <div className="empty-panel panel"><Icon name="check" size={28} /><strong>这里暂时是空的</strong><span>{filter === "date" ? `${selectedDate} 没有安排事项。` : "给今天留一点呼吸的空间。"}</span></div>}
        </div></>}
        {view === "timeline" && <TodoTimeline todos={todos} links={timelineLinks} setLinks={setTimelineLinks} compactTodoIds={compactTodoIds} setCompactTodoIds={setCompactTodoIds} todayKey={todayKey} nowMs={nowMs} onEdit={openEditor} onComplete={markComplete} onReceivedFeedback={receivedFeedback} onDelete={deleteTodo} />}
      </section>
      <aside className="focus-column">
        <section className="focus-card panel">
          <div className="focus-top"><div><span className="eyebrow">POMODORO</span><h3>{focus.mode === "focus" ? "专注时段" : "休息时段"}</h3></div><Icon name="timer" /></div>
          <div className={"timer-ring " + (focus.awaitingTransition ? "awaiting" : "")}><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="53" /><circle className="timer-progress" cx="60" cy="60" r="53" style={{ strokeDashoffset: 333 * (1 - seconds / (focus.mode === "focus" ? 1500 : 300)) }} /></svg><div><strong>{formatClock(seconds)}</strong><span>{focus.awaitingTransition ? "等待手动切换" : focus.running ? "正在计时" : "准备开始"}</span></div></div>
          <button className="focus-button" onClick={onToggleFocus}><Icon name={focus.running ? "pause" : focus.awaitingTransition ? "chevron" : "play"} size={20} />{focus.running ? "暂停" : focus.awaitingTransition ? `切换至${focus.mode === "focus" ? "休息" : "专注"}` : focus.mode === "focus" ? "开始专注" : "开始休息"}</button>
          <div className="mode-switch"><button className={focus.mode === "focus" ? "active" : ""} onClick={() => onSetMode("focus")}>25 分钟</button><button className={focus.mode === "break" ? "active" : ""} onClick={() => onSetMode("break")}>5 分钟休息</button></div>
          <div className="focus-transition-setting"><div><strong>阶段切换</strong><span>{focus.transitionMode === "auto" ? "到时提醒，并自动开始下一阶段" : "到时提醒，等待你确认切换"}</span></div><div><button className={focus.transitionMode === "auto" ? "active" : ""} onClick={() => onTransitionMode("auto")}>自动</button><button className={focus.transitionMode === "manual" ? "active" : ""} onClick={() => onTransitionMode("manual")}>手动</button></div></div>
        </section>
        <section className="focus-stats panel"><span className="eyebrow">TODAY</span><div><strong>{focus.completedSessions}</strong><span>完成番茄</span></div><div><strong>{focus.focusMinutes}</strong><span>专注分钟</span></div></section>
        <section className="floating-tip panel"><Icon name="expand" /><div><strong>透明悬浮待办</strong><span>打开其他软件时也能控制计时与完成待办。</span></div><button onClick={onOpenFloating}>打开</button></section>
      </aside>
      {adding && <AppFormDialog title={editing ? "修改事务" : "新建事务"} description={newTodoDate ? `已选 ${newTodoDate}；可以在下方改日期。` : "待我处理的事安排计划时间；等待反馈的事安排下一次跟进。"} confirmLabel={editing ? "保存修改" : "创建事务"} fields={[{ name: "title", label: "这件事是什么", value: editing?.title ?? "", placeholder: "例如：确认项目方案", required: true }, { name: "status", label: "当前状态", type: "select", value: draftStatus, options: [{ value: "action", label: "待我处理" }, { value: "waiting", label: "等待反馈" }] }, { name: "description", label: "补充说明", type: "textarea", value: editing?.description ?? "", placeholder: "记录背景、完成标准或下一步动作" }, { name: "priority", label: "优先级", type: "select", value: editing?.priority ?? "medium", options: [{ value: "high", label: "高优先级" }, { value: "medium", label: "中优先级" }, { value: "low", label: "低优先级" }] }, { name: "planDate", label: "计划日期", type: "date", value: editing?.planDate ?? newTodoDate ?? todayKey, required: true, visibleWhen: { name: "status", value: "action" } }, { name: "time", label: "计划时间", type: "time", value: editing?.time ?? "18:00", visibleWhen: { name: "status", value: "action" } }, { name: "reminder", label: "提醒时间（可选）", type: "datetime-local", value: editing?.reminder ?? "", visibleWhen: { name: "status", value: "action" } }, { name: "waitingOn", label: "在等谁的反馈（可选）", value: editing?.waitingOn ?? "", placeholder: "例如：客户 / 同事小陈", visibleWhen: { name: "status", value: "waiting" } }, { name: "followUpAt", label: "下次跟进时间（留空也会提示）", type: "datetime-local", value: editing?.followUpAt ?? (newTodoDate ? `${newTodoDate}T18:00` : ""), visibleWhen: { name: "status", value: "waiting" } }]} onSubmit={saveTodo} onClose={() => { setAdding(false); setEditing(null); setNewTodoDate(null); }} />}
      {importPreview && <AppFormDialog title="导入 MD 待办" description={`已读取 ${importPreview.files.length} 个文件；确认后写入待办，时间轴会同步显示。`} confirmLabel={importableItems.length ? `导入 ${importableItems.length} 项` : "关闭"} onSubmit={confirmMarkdownImport} onClose={() => setImportPreview(null)}>
        <div className="todo-import-preview">
          <p><strong>{importableItems.length}</strong> 项可导入 · {importPreview.items.length - importableItems.length} 项重复 · {importPreview.issues.length} 处需要检查</p>
          {importableItems.length > 0 && <div className="todo-import-preview-list">{importableItems.slice(0, 12).map((item) => <div key={item.importSourceKey}><span>{item.completed ? "✓" : "○"}</span><strong>{item.title}</strong><time>{item.planDate} {item.time}</time></div>)}{importableItems.length > 12 && <small>还有 {importableItems.length - 12} 项未在这里展开，确认后会一并导入。</small>}</div>}
          {importPreview.issues.length > 0 && <div className="todo-import-issues"><strong>未导入的行</strong>{importPreview.issues.slice(0, 8).map((issue, index) => <p key={`${issue.sourceFile}-${issue.sourceLine}-${index}`}>{issue.sourceFile}{issue.sourceLine ? `:${issue.sourceLine}` : ""} · {issue.reason}</p>)}{importPreview.issues.length > 8 && <small>另有 {importPreview.issues.length - 8} 处问题未展开。</small>}</div>}
          {!importableItems.length && !importPreview.issues.length && <p>没有可导入的待办。</p>}
        </div>
      </AppFormDialog>}
    </div>
  );
}
