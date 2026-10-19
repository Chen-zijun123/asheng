import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { hideFloatingWindow, restoreFloatingWindowSize, setFloatingSize, startWindowDrag } from "../desktop";
import { Icon } from "../Icon";
import { setTodoCompletion, type FocusState, type MusicPlayMode, type Todo, type Track } from "../models";
import { useStoredState } from "../storage";
import { formatAudioTime, formatClock } from "../utils";

export function FloatingWidget({ displayName, dateLabel, weatherLabel, todos, setTodos, focus, seconds, onToggleFocus, track, playing, progress, duration, playMode, onPlayPause, onPrevious, onNext, onSeek, onPlayMode, fallbackClose }: {
  displayName: string;
  dateLabel: string;
  weatherLabel: string;
  todos: Todo[];
  setTodos: Dispatch<SetStateAction<Todo[]>>;
  focus: FocusState;
  seconds: number;
  onToggleFocus: () => void;
  track: Track | null;
  playing: boolean;
  progress: number;
  duration: number;
  playMode: MusicPlayMode;
  onPlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (value: number) => void;
  onPlayMode: (mode: MusicPlayMode) => void;
  fallbackClose?: () => void;
}) {
  const [sizeMode, setSizeMode] = useStoredState<"compact" | "standard" | "expanded">("asheng-floating-size-v1", "standard");
  const [opacity, setOpacity] = useStoredState("asheng-floating-opacity-v2", 74);
  const [showOpacity, setShowOpacity] = useState(false);
  const [showSizes, setShowSizes] = useState(false);
  const [showTodos, setShowTodos] = useState(true);
  const [selectedTodoId, setSelectedTodoId] = useState<number | null>(null);
  useEffect(() => {
    void restoreFloatingWindowSize(sizeMode).catch((error) => console.warn("无法恢复悬浮窗尺寸", error));
  // Only repair a previously undersized window on mount; a mode change sets its own size.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const chooseSize = async (mode: "compact" | "standard" | "expanded") => {
    setSizeMode(mode);
    setShowSizes(false);
    await setFloatingSize(mode);
  };
  const close = async () => {
    if (!(await hideFloatingWindow())) fallbackClose?.();
  };

  const modes = [{ id: "loop", icon: "repeat", label: "列表循环" }, { id: "repeat-one", icon: "repeatOne", label: "单曲循环" }, { id: "shuffle", icon: "shuffle", label: "随机播放" }] as const;
  const sortMoment = (todo: Todo) => todo.status === "waiting" ? todo.followUpAt ?? "0000" : `${todo.planDate}T${todo.time}`;
  const orderedTodos = [...todos].sort((a, b) => Number(a.completed) - Number(b.completed) || sortMoment(a).localeCompare(sortMoment(b)));
  const selectedTodo = todos.find((todo) => todo.id === selectedTodoId) ?? null;
  const toggleTodo = (todo: Todo) => setTodos((current) => current.map((item) => item.id === todo.id ? setTodoCompletion(item, !item.completed) : item));

  const compact = sizeMode === "compact";
  return <aside className={`floating-widget size-${sizeMode} ${compact ? "compact" : ""}`} style={{ "--widget-opacity": opacity / 100 } as React.CSSProperties}>
    <div className="floating-head" onPointerDown={(event) => { if ((event.target as HTMLElement).closest("button, input")) return; void startWindowDrag(); }}>
      <span><i />{displayName}专注</span>
      <div><button title="透明度" onClick={() => { setShowOpacity(!showOpacity); setShowSizes(false); }}>◐</button><button title={compact ? "展开悬浮窗" : "窗口尺寸"} onClick={() => { if (compact) { void chooseSize("standard"); return; } setShowSizes(!showSizes); setShowOpacity(false); }}><Icon name={compact ? "grow" : "chevron"} size={15} /></button><button title="关闭悬浮窗" onClick={() => void close()}><Icon name="close" size={15} /></button></div>
    </div>
    {showOpacity && <div className="opacity-pop"><span>透明度 {opacity}%</span><input type="range" min="35" max="100" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} /></div>}
    {showSizes && <div className="floating-size-pop">{([['compact','紧凑','只保留计时'],['standard','标准','日常悬浮'],['expanded','展开','显示更多待办']] as const).map(([id,label,note]) => <button key={id} className={sizeMode === id ? "active" : ""} onClick={() => void chooseSize(id)}><span>{label}</span><small>{note}</small></button>)}</div>}
    {!compact && <div className="floating-day"><div><span>{dateLabel}</span><strong>今天</strong></div><div><Icon name="weather" size={14} /><span>{weatherLabel}</span></div></div>}
    <div className="floating-timer"><Icon name="timer" /><div><small>{focus.mode === "focus" ? "专注" : "休息"}</small><strong>{formatClock(seconds)}</strong></div><button onClick={onToggleFocus}><Icon name={focus.running ? "pause" : "play"} size={14} /></button></div>
    {!compact && <>
      <section className={"floating-todos " + (showTodos ? "expanded" : "collapsed")}>
        <button className="floating-todos-toggle" onClick={() => setShowTodos(!showTodos)}><span><Icon name="check" size={14} />全部待办</span><b>{todos.filter((todo) => !todo.completed).length} 未完成</b><Icon name="chevron" size={14} /></button>
        {showTodos && <div className="floating-list">{orderedTodos.map((todo) => <article className={todo.completed ? "completed" : ""} key={todo.id}><button className="floating-check" aria-label={todo.completed ? "恢复待办" : "完成待办"} onClick={() => toggleTodo(todo)}>{todo.completed && <Icon name="check" size={11} />}</button><button className="floating-todo-open" onClick={() => setSelectedTodoId(todo.id)}><span>{todo.title}</span><small>{todo.status === "waiting" ? todo.followUpAt ? `跟进 ${todo.followUpAt.slice(5).replace("T", " · ")}` : "待设跟进时间" : `${todo.planDate.slice(5)} · ${todo.time}`}</small></button></article>)}{!todos.length && <div className="floating-empty">还没有待办事项</div>}</div>}
      </section>
      {selectedTodo && <section className="floating-todo-detail"><header><span>待办详情</span><button title="关闭详情" onClick={() => setSelectedTodoId(null)}><Icon name="close" size={13} /></button></header><strong>{selectedTodo.title}</strong><p>{selectedTodo.description || "没有补充描述"}</p><div><span>{selectedTodo.status === "waiting" ? selectedTodo.followUpAt ? `等待${selectedTodo.waitingOn ? ` ${selectedTodo.waitingOn}` : ""}反馈 · ${selectedTodo.followUpAt.replace("T", " ")} 跟进` : "等待反馈 · 未设跟进时间" : `计划 ${selectedTodo.planDate} · ${selectedTodo.time}`}</span>{selectedTodo.status === "action" && selectedTodo.reminder && <span>提醒 {new Date(selectedTodo.reminder).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}<span>{selectedTodo.completedAt ? `完成于 ${new Date(selectedTodo.completedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : "尚未完成"}</span></div><button className="floating-detail-action" onClick={() => toggleTodo(selectedTodo)}>{selectedTodo.completed ? "恢复为未完成" : "标记为已完成"}</button></section>}
      <div className="floating-music">{track ? <><div className="floating-music-title"><span className="floating-track-dot" style={{ background: track.color }}><Icon name="music" size={12} /></span><div><strong>{track.title}</strong><small>{formatAudioTime(progress)} / {formatAudioTime(duration)}</small></div></div><input aria-label="悬浮窗音乐进度" type="range" min="0" max={Math.max(duration, 1)} step=".1" value={Math.min(progress, Math.max(duration, 1))} onChange={(event) => onSeek(Number(event.target.value))} /><div className="floating-music-controls"><div className="floating-play-modes">{modes.map((mode) => <button key={mode.id} className={playMode === mode.id ? "active" : ""} title={mode.label} aria-label={`悬浮窗${mode.label}`} onClick={() => onPlayMode(mode.id)}><Icon name={mode.icon} size={13} /></button>)}</div><div className="floating-transport"><button title="上一首" onClick={onPrevious}><Icon name="prev" size={14} /></button><button className="floating-music-play" title={playing ? "暂停" : "播放"} onClick={onPlayPause}><Icon name={playing ? "pause" : "play"} size={14} /></button><button title="下一首" onClick={onNext}><Icon name="next" size={14} /></button></div></div></> : <div className="floating-music-empty"><Icon name="music" size={15} />添加本地音乐后，可在这里控制播放</div>}</div>
      <div className="floating-foot"><span>透明度 {opacity}%</span><span>始终置顶 · 拖动标题栏</span></div>
    </>}
  </aside>;
}
