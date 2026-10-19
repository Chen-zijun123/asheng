import { useEffect, useRef, useState } from "react";
import "./App.css";
import { hideCompanionWindow, isMobileRuntime, loadDesktopSnapshot, localAssetUrl, notifyUser, pickLocalAudioFiles, prepareNotifications, saveDesktopSnapshot, showCompanionWindow, showFloatingWindow, showReminder, syncDisplayName, toggleAppFullscreen } from "./desktop";
import { Icon, IconName } from "./Icon";
import type { AppSnapshot, DiaryMap, FocusState, ModuleId, MusicPlaylist, MusicPlayMode, Note, ReminderPayload, ThemeMode, ThemeStyle, TimelineLink, Todo, Track, WeatherNow, Whiteboard, Workflow } from "./models";
import { completeFocusStage, defaultSettings, initialBoard, initialFocus, initialNotes, initialTodos, initialWorkflow, migrateWorkflows, normalizeDiaries, normalizeFocus, normalizeSettings, normalizeTimelineLinks, normalizeTodos, normalizeTracks, uid } from "./models";
import { readStored, useStoredState } from "./storage";
import { downloadText, fileStem, formatAudioTime, safeTrack } from "./utils";
import { DiaryView } from "./modules/DiaryView";
import { FloatingWidget } from "./modules/FloatingWidget";
import { MusicView } from "./modules/MusicView";
import { NotesView } from "./modules/NotesView";
import { OnboardingGuide } from "./modules/OnboardingGuide";
import { SettingsView } from "./modules/SettingsView";
import { TodosView } from "./modules/TodosView";
import { WhiteboardsView } from "./modules/WhiteboardsView";
import { WorkflowsView } from "./modules/WorkflowsView";
import { AssistantView } from "./modules/AssistantView";
import { AppConfirmDialog } from "./components/AppDialog";
import { loadMobileAudio, removeMobileAudio, storeMobileAudio } from "./mobileFiles";
import { fetchCurrentWeather } from "./weather";

const navItems: Array<{ id: ModuleId; label: string; icon: IconName }> = [
  { id: "todos", label: "待办", icon: "check" },
  { id: "diary", label: "日记", icon: "calendar" },
  { id: "notes", label: "笔记", icon: "note" },
  { id: "whiteboard", label: "白板", icon: "pen" },
  { id: "workflow", label: "工作流", icon: "flow" },
  { id: "music", label: "音乐", icon: "music" },
  { id: "assistant", label: "智能助手", icon: "spark" },
];

const colors = ["#8c7cf7", "#58c8b4", "#e488a5", "#d6a568", "#63a7e8"];

type EditableState = Omit<AppSnapshot, "version" | "updatedAt" | "compactTodoIds"> & {
  compactTodoIds: number[];
  autoPlayFocus: boolean;
  volume: number;
};
type UndoEntry = { state: EditableState; signature: string; domain: string; at: number; gesture: number | null };

function focusSeconds(focus: FocusState) {
  if (!focus.running || !focus.endAt) return focus.remaining;
  return Math.max(0, Math.ceil((focus.endAt - Date.now()) / 1000));
}

function App() {
  const isFloating = window.location.hash === "#floating" || new URLSearchParams(window.location.search).get("window") === "floating";
  const [activeModule, setActiveModule] = useState<ModuleId>("todos");
  const [themeMode, setThemeMode] = useStoredState<ThemeMode>("asheng-theme-mode", () => readStored<ThemeMode>("nova-theme", "dark"));
  const [themeStyle, setThemeStyle] = useStoredState<ThemeStyle>("asheng-theme-style", "tech");
  const [todos, setTodos] = useStoredState<Todo[]>("asheng-todos-v2", () => readStored("nova-todos", initialTodos), normalizeTodos);
  const [timelineLinks, setTimelineLinks] = useStoredState<TimelineLink[]>("asheng-timeline-links-v1", [], normalizeTimelineLinks);
  const [compactTodoIds, setCompactTodoIds] = useStoredState<number[]>("asheng-timeline-compact-todos", []);
  const [diaries, setDiaries] = useStoredState<DiaryMap>("asheng-diaries-v2", () => normalizeDiaries(readStored("nova-diaries", {})));
  const [notes, setNotes] = useStoredState<Note[]>("asheng-notes-v2", () => readStored("nova-notes", initialNotes));
  const [boards, setBoards] = useStoredState<Whiteboard[]>("asheng-boards-v2", [initialBoard]);
  const [workflows, setWorkflows] = useStoredState<Workflow[]>("asheng-workflows-v2", () => migrateWorkflows(readStored("nova-workflow", null)));
  const [tracks, setTracks] = useStoredState<Track[]>("asheng-tracks-v2", [], normalizeTracks);
  const [focus, setFocus] = useStoredState<FocusState>("asheng-focus-v2", () => ({ ...initialFocus, completedSessions: readStored("nova-focus-sessions", 0), focusMinutes: readStored("nova-focus-minutes", 0) }), normalizeFocus);
  const [settings, setSettings] = useStoredState("asheng-settings-v2", defaultSettings, normalizeSettings);
  const [selectedNoteId, setSelectedNoteId] = useStoredState("asheng-selected-note", notes[0]?.id ?? 1);
  const [selectedBoardId, setSelectedBoardId] = useStoredState("asheng-selected-board", boards[0]?.id ?? initialBoard.id);
  const [selectedWorkflowId, setSelectedWorkflowId] = useStoredState("asheng-selected-workflow", workflows[0]?.id ?? initialWorkflow.id);
  const [currentTrackId, setCurrentTrackId] = useStoredState<string | null>("asheng-current-track", tracks[0]?.id ?? null);
  const [musicPlaylists, setMusicPlaylists] = useStoredState<MusicPlaylist[]>("asheng-music-playlists-v1", []);
  const [activePlaylistId, setActivePlaylistId] = useStoredState("asheng-active-playlist", "all");
  const [musicPlayMode, setMusicPlayMode] = useStoredState<MusicPlayMode>("asheng-music-play-mode", "loop");
  const [autoPlayFocus, setAutoPlayFocus] = useStoredState("asheng-focus-music", true);
  const [floatingFallbackOpen, setFloatingFallbackOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [desktopHydrated, setDesktopHydrated] = useState(false);
  const undoHistoryRef = useRef<{ entries: UndoEntry[]; index: number; restoring: boolean }>({ entries: [], index: -1, restoring: false });
  const editGestureRef = useRef<{ serial: number; active: boolean; releaseTimer: number | null }>({ serial: 0, active: false, releaseTimer: null });
  const guideHandledThisLaunch = useRef(false);
  const [, setTick] = useState(Date.now());
  const [musicPlaying, setMusicPlaying] = useStoredState("asheng-music-playing", false);
  const [musicProgress, setMusicProgress] = useStoredState("asheng-music-progress", 0);
  const [musicDuration, setMusicDuration] = useStoredState("asheng-music-duration", 0);
  const [volume, setVolume] = useStoredState("asheng-volume", .68);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [pendingRemoveTrack, setPendingRemoveTrack] = useState<Track | null>(null);
  const [focusNotice, setFocusNotice] = useState<{ id: number; title: string; description: string; manual: boolean } | null>(null);
  const [weatherNow, setWeatherNow] = useStoredState<WeatherNow | null>("asheng-weather-cache-v1", null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const focusRef = useRef(focus);
  const audioRef = useRef<HTMLAudioElement>(null);
  const previewEnabled = import.meta.env.DEV && new URLSearchParams(window.location.search).get("previewMusic") === "1";
  const previewTracks: Track[] = previewEnabled ? [
    { id: "preview-northern", title: "Northern Light", artist: "本地音乐 · 氛围预览", duration: 204, color: "#58d8bd" },
    { id: "preview-dreams", title: "Sweet Dreams", artist: "夜航歌单", duration: 142, color: "#d6a568" },
    { id: "preview-rain", title: "Rain on Glass", artist: "雨天收藏", duration: 238, color: "#63a7e8" },
    { id: "preview-piano", title: "Soft Room", artist: "安静钢琴", duration: 186, color: "#e488a5" },
  ] : [];
  const musicLibrary = tracks.length ? tracks : previewTracks;
  const currentTrack = musicLibrary.find((track) => track.id === currentTrackId) ?? musicLibrary[0] ?? null;
  const activePlaylist = musicPlaylists.find((playlist) => playlist.id === activePlaylistId);
  const playbackQueue = activePlaylist ? musicLibrary.filter((track) => activePlaylist.trackIds.includes(track.id)) : musicLibrary;
  const seconds = focusSeconds(focus);
  const displayName = settings.displayName || "阿笙";
  const today = new Date();
  const todayKey = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  const todayDiary = diaries[todayKey];
  const floatingDate = today.toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "short" });
  const floatingWeather = settings.liveWeather && weatherNow
    ? `${weatherNow.condition} · ${Math.round(weatherNow.temperature)}°C`
    : [todayDiary?.weather || "天气待记录", todayDiary?.temperature].filter(Boolean).join(" · ");

  const refreshWeather = async () => {
    if (!settings.weatherLocation) return;
    setWeatherLoading(true);
    try { setWeatherNow(await fetchCurrentWeather(settings.weatherLocation)); }
    catch (error) { console.warn("无法更新实时天气", error); }
    finally { setWeatherLoading(false); }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.dataset.style = themeStyle;
  }, [themeMode, themeStyle]);

  useEffect(() => {
    document.documentElement.dataset.textSize = settings.textSize;
    void syncDisplayName(displayName);
  }, [displayName, settings.textSize]);

  useEffect(() => { focusRef.current = focus; }, [focus]);

  useEffect(() => {
    if (isFloating || !desktopHydrated) return;
    if (settings.companionEnabled) void showCompanionWindow(); else void hideCompanionWindow();
  }, [isFloating, desktopHydrated, settings.companionEnabled]);

  useEffect(() => {
    if (isFloating || !settings.liveWeather || !settings.weatherLocation) return;
    void refreshWeather();
    const timer = window.setInterval(() => void refreshWeather(), 30 * 60_000);
    return () => window.clearInterval(timer);
  }, [isFloating, settings.liveWeather, settings.weatherLocation?.latitude, settings.weatherLocation?.longitude]);

  useEffect(() => {
    if (isFloating) return;
    loadDesktopSnapshot().then((snapshot) => {
      if (!snapshot) return;
      const legacy = snapshot as Partial<AppSnapshot> & { theme?: ThemeMode; workflow?: unknown; whiteboard?: unknown };
      if (legacy.themeMode || legacy.theme) setThemeMode(legacy.themeMode ?? legacy.theme ?? "dark");
      if (legacy.themeStyle) setThemeStyle(legacy.themeStyle);
      if (Array.isArray(legacy.todos)) setTodos(normalizeTodos(legacy.todos));
      if (Array.isArray(legacy.timelineLinks)) setTimelineLinks(normalizeTimelineLinks(legacy.timelineLinks));
      if (Array.isArray(legacy.compactTodoIds)) setCompactTodoIds(legacy.compactTodoIds.filter((id): id is number => typeof id === "number"));
      if (legacy.diaries) setDiaries(normalizeDiaries(legacy.diaries));
      if (Array.isArray(legacy.notes)) setNotes(legacy.notes);
      if (Array.isArray(legacy.boards) && legacy.boards.length) setBoards(legacy.boards);
      if (Array.isArray(legacy.workflows) && legacy.workflows.length) setWorkflows(legacy.workflows);
      else if (legacy.workflow) setWorkflows(migrateWorkflows(legacy.workflow));
      if (Array.isArray(legacy.tracks)) setTracks(normalizeTracks(legacy.tracks));
      if (Array.isArray(legacy.musicPlaylists)) setMusicPlaylists(legacy.musicPlaylists);
      if (typeof legacy.activePlaylistId === "string") setActivePlaylistId(legacy.activePlaylistId);
      if (legacy.musicPlayMode === "loop" || legacy.musicPlayMode === "repeat-one" || legacy.musicPlayMode === "shuffle") setMusicPlayMode(legacy.musicPlayMode);
      if (legacy.focus) setFocus(normalizeFocus(legacy.focus));
      if (legacy.settings) setSettings(normalizeSettings(legacy.settings));
    }).finally(() => setDesktopHydrated(true));
  }, [isFloating]);

  useEffect(() => {
    if (isFloating || !desktopHydrated) return;
    const timer = window.setTimeout(() => {
      void saveDesktopSnapshot({ version: 8, themeMode, themeStyle, todos, timelineLinks, compactTodoIds, diaries, notes, boards, workflows, tracks: tracks.filter((track) => !track.sessionOnly).map(safeTrack), musicPlaylists, activePlaylistId, musicPlayMode, focus, settings, updatedAt: new Date().toISOString() });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [isFloating, desktopHydrated, themeMode, themeStyle, todos, timelineLinks, compactTodoIds, diaries, notes, boards, workflows, tracks, musicPlaylists, activePlaylistId, musicPlayMode, focus, settings]);

  useEffect(() => {
    if (isFloating || !desktopHydrated) return;
    const gesture = editGestureRef.current;
    const start = () => { if (gesture.releaseTimer !== null) window.clearTimeout(gesture.releaseTimer); gesture.serial++; gesture.active = true; };
    const end = () => { if (gesture.releaseTimer !== null) window.clearTimeout(gesture.releaseTimer); gesture.releaseTimer = window.setTimeout(() => { gesture.active = false; gesture.releaseTimer = null; }, 120); };
    document.addEventListener("pointerdown", start, true);
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
    return () => { document.removeEventListener("pointerdown", start, true); document.removeEventListener("pointerup", end, true); document.removeEventListener("pointercancel", end, true); if (gesture.releaseTimer !== null) window.clearTimeout(gesture.releaseTimer); };
  }, [isFloating, desktopHydrated]);

  useEffect(() => {
    if (isFloating || !desktopHydrated) return;
    const state: EditableState = { themeMode, themeStyle, todos, timelineLinks, compactTodoIds, diaries, notes, boards, workflows, tracks, musicPlaylists, activePlaylistId, musicPlayMode, focus, settings, autoPlayFocus, volume };
    const signature = JSON.stringify(state);
    const history = undoHistoryRef.current;
    if (history.restoring) { history.restoring = false; return; }
    const previous = history.entries[history.index];
    if (previous?.signature === signature) return;
    const domain = previous ? (Object.keys(state) as Array<keyof EditableState>).filter((key) => JSON.stringify(state[key]) !== JSON.stringify(previous.state[key])).join(",") : "initial";
    const at = Date.now();
    const gesture = editGestureRef.current.active ? editGestureRef.current.serial : null;
    const entry: UndoEntry = { state: JSON.parse(signature) as EditableState, signature, domain, at, gesture };
    const sameGesture = gesture !== null && previous?.gesture === gesture && ["notes", "diaries", "boards", "workflows", "timelineLinks"].includes(domain);
    const sameTypingBurst = gesture === null && previous?.gesture === null && ["notes", "diaries", "boards", "workflows"].includes(domain) && at - (previous?.at ?? 0) < 650;
    if (previous && history.index === history.entries.length - 1 && domain === previous.domain && (sameGesture || sameTypingBurst)) {
      history.entries[history.index] = entry;
    } else {
      history.entries = history.entries.slice(0, history.index + 1);
      history.entries.push(entry);
      if (history.entries.length > 80) history.entries.shift();
      history.index = history.entries.length - 1;
    }
  }, [isFloating, desktopHydrated, themeMode, themeStyle, todos, timelineLinks, compactTodoIds, diaries, notes, boards, workflows, tracks, musicPlaylists, activePlaylistId, musicPlayMode, focus, settings, autoPlayFocus, volume]);

  useEffect(() => {
    if (isFloating || !desktopHydrated) return;
    const onUndoKey = (event: KeyboardEvent) => {
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.key.toLowerCase() !== "z") return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      const history = undoHistoryRef.current;
      const nextIndex = history.index + (event.shiftKey ? 1 : -1);
      const entry = history.entries[nextIndex];
      if (!entry) return;
      event.preventDefault();
      event.stopPropagation();
      history.index = nextIndex;
      history.restoring = true;
      const state = entry.state;
      setThemeMode(state.themeMode); setThemeStyle(state.themeStyle);
      setTodos(state.todos); setTimelineLinks(state.timelineLinks); setCompactTodoIds(state.compactTodoIds);
      setDiaries(state.diaries); setNotes(state.notes); setBoards(state.boards); setWorkflows(state.workflows);
      setTracks(state.tracks); setMusicPlaylists(state.musicPlaylists); setActivePlaylistId(state.activePlaylistId);
      setMusicPlayMode(state.musicPlayMode); setFocus(state.focus); setSettings(state.settings);
      setAutoPlayFocus(state.autoPlayFocus); setVolume(state.volume);
    };
    document.addEventListener("keydown", onUndoKey, true);
    return () => document.removeEventListener("keydown", onUndoKey, true);
  }, [isFloating, desktopHydrated]);

  useEffect(() => {
    const todoIds = new Set(todos.map((todo) => todo.id));
    setTimelineLinks((current) => {
      const valid = current.filter((link) => todoIds.has(link.fromId) && todoIds.has(link.toId));
      return valid.length === current.length ? current : valid;
    });
  }, [todos]);

  useEffect(() => {
    if (isFloating || !desktopHydrated || guideHandledThisLaunch.current) return;
    guideHandledThisLaunch.current = true;
    if (settings.showOnboarding) setGuideOpen(true);
  }, [isFloating, desktopHydrated, settings.showOnboarding]);

  useEffect(() => {
    if (!focus.running) return;
    const timer = window.setInterval(() => {
      setTick(Date.now());
      if (isFloating) return;
      const current = focusRef.current;
      if (!current.running || !current.endAt || current.endAt > Date.now()) return;
      const { next, title, description, manual } = completeFocusStage(current);
      focusRef.current = next;
      setFocus(next);
      if (settings.notifications) {
        const payload: ReminderPayload = { id: Date.now(), kind: "focus", title, description, manual, createdAt: new Date().toISOString() };
        setFocusNotice({ id: payload.id, title, description, manual });
        void showReminder(payload, settings.reminderSound);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [focus.running, isFloating, settings.notifications]);

  useEffect(() => {
    if (!focusNotice || focusNotice.manual) return;
    const timer = window.setTimeout(() => setFocusNotice((current) => current?.id === focusNotice.id ? null : current), 8000);
    return () => window.clearTimeout(timer);
  }, [focusNotice]);

  useEffect(() => {
    if (isFloating || !settings.notifications) return;
    const check = () => {
      const now = Date.now();
      const due = todos.filter((todo) => !todo.completed && (todo.status === "waiting" ? Boolean(todo.followUpAt && !todo.followUpSent && new Date(todo.followUpAt).getTime() <= now) : Boolean(todo.reminder && !todo.reminderSent && new Date(todo.reminder).getTime() <= now)));
      if (!due.length) return;
      const todo = due[0];
      const waiting = todo.status === "waiting";
      const description = waiting ? `该跟进${todo.waitingOn ? ` ${todo.waitingOn}` : ""} 的反馈了。${todo.description || "确认进展，别让这件事悄悄遗漏。"}` : todo.description || `计划时间 ${todo.time}`;
      void showReminder({ id: Date.now(), kind: "todo", title: todo.title, description, todoId: todo.id, createdAt: new Date().toISOString() }, settings.reminderSound);
      setTodos((current) => current.map((item) => item.id === todo.id ? waiting ? { ...item, followUpSent: true } : { ...item, reminderSent: true } : item));
    };
    check();
    const timer = window.setInterval(check, 5_000);
    return () => window.clearInterval(timer);
  }, [isFloating, todos, settings.notifications, settings.reminderSound]);

  useEffect(() => {
    let active = true;
    void Promise.all(tracks.filter((track) => track.path || track.mobileStored).map(async (track) => {
      if (track.path) return [track.id, await localAssetUrl(track.path)] as const;
      const blob = await loadMobileAudio(track.id);
      return blob ? [track.id, URL.createObjectURL(blob)] as const : null;
    })).then((entries) => {
      if (!active) return;
      const available = entries.filter((entry): entry is readonly [string, string] => Boolean(entry));
      setResolvedUrls((current) => ({ ...current, ...Object.fromEntries(available) }));
    });
    return () => { active = false; };
  }, [tracks]);

  const audioSrc = currentTrack?.src ?? (currentTrack ? resolvedUrls[currentTrack.id] : undefined);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    if (musicPlaying) void audio.play().catch(() => setMusicPlaying(false)); else audio.pause();
  }, [musicPlaying, currentTrack?.id, audioSrc]);
  useEffect(() => {
    if (isFloating) return;
    const audio = audioRef.current;
    if (!audio || !audioSrc || !Number.isFinite(musicProgress)) return;
    if (Math.abs(audio.currentTime - musicProgress) > 1.1) audio.currentTime = Math.max(0, Math.min(musicProgress, audio.duration || musicProgress));
  }, [isFloating, musicProgress, currentTrack?.id, audioSrc]);
  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);
  useEffect(() => {
    if (focus.running && focus.mode === "focus" && autoPlayFocus && currentTrack) setMusicPlaying(true);
  }, [focus.running, focus.mode, autoPlayFocus, currentTrack?.id]);
  useEffect(() => {
    if (previewEnabled) return;
    if (currentTrackId && tracks.some((track) => track.id === currentTrackId)) return;
    setCurrentTrackId(tracks[0]?.id ?? null);
  }, [tracks, currentTrackId, previewEnabled]);

  const toggleFocus = () => {
    setFocusNotice(null);
    if (!focusRef.current.running && !focusRef.current.awaitingTransition && settings.notifications) void prepareNotifications();
    setFocus((current) => {
    if (current.awaitingTransition) {
      const mode = current.mode === "focus" ? "break" : "focus";
      return { ...current, mode, running: false, endAt: null, remaining: mode === "focus" ? 25 * 60 : 5 * 60, awaitingTransition: false };
    }
    if (current.running) return { ...current, running: false, remaining: focusSeconds(current), endAt: null };
    return { ...current, running: true, endAt: Date.now() + current.remaining * 1000 };
    });
  };
  const setFocusMode = (mode: "focus" | "break") => { setFocusNotice(null); setFocus((current) => ({ ...current, mode, running: false, endAt: null, remaining: mode === "focus" ? 25 * 60 : 5 * 60, awaitingTransition: false })); };
  const setFocusTransitionMode = (transitionMode: "auto" | "manual") => setFocus((current) => ({ ...current, transitionMode }));
  const openFloating = async () => { if (!(await showFloatingWindow())) setFloatingFallbackOpen(true); };

  const createSnapshot = (): AppSnapshot => ({ version: 8, themeMode, themeStyle, todos, timelineLinks, compactTodoIds, diaries, notes, boards, workflows, tracks: tracks.filter((track) => !track.sessionOnly).map(safeTrack), musicPlaylists, activePlaylistId, musicPlayMode, focus, settings, updatedAt: new Date().toISOString() });
  const backup = () => downloadText(displayName + "备份-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(createSnapshot(), null, 2), "application/json;charset=utf-8");
  const restore = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result ?? "{}")) as Partial<AppSnapshot> & { theme?: ThemeMode; workflow?: unknown };
        setThemeMode(data.themeMode ?? data.theme ?? "dark");
        if (data.themeStyle) setThemeStyle(data.themeStyle);
        if (Array.isArray(data.todos)) setTodos(normalizeTodos(data.todos));
        setTimelineLinks(normalizeTimelineLinks(data.timelineLinks));
        setCompactTodoIds(Array.isArray(data.compactTodoIds) ? data.compactTodoIds.filter((id): id is number => typeof id === "number") : []);
        setDiaries(normalizeDiaries(data.diaries));
        if (Array.isArray(data.notes)) setNotes(data.notes);
        if (Array.isArray(data.boards) && data.boards.length) setBoards(data.boards);
        if (Array.isArray(data.workflows) && data.workflows.length) setWorkflows(data.workflows); else if (data.workflow) setWorkflows(migrateWorkflows(data.workflow));
        if (Array.isArray(data.tracks)) setTracks(normalizeTracks(data.tracks));
        if (Array.isArray(data.musicPlaylists)) setMusicPlaylists(data.musicPlaylists);
        if (typeof data.activePlaylistId === "string") setActivePlaylistId(data.activePlaylistId);
        if (data.musicPlayMode === "loop" || data.musicPlayMode === "repeat-one" || data.musicPlayMode === "shuffle") setMusicPlayMode(data.musicPlayMode);
        if (data.focus) setFocus(normalizeFocus(data.focus));
        if (data.settings) setSettings(normalizeSettings(data.settings));
        void notifyUser("恢复完成", displayName + "已经载入备份中的数据。");
      } catch { window.alert("这个备份文件无法读取。"); }
    };
    reader.readAsText(file, "utf-8");
  };

  const addNativeTracks = async () => {
    const paths = await pickLocalAudioFiles();
    if (!paths.length) return;
    const added = paths.map((path, index) => ({ id: uid("track"), title: fileStem(path), artist: "本地音乐", duration: 0, color: colors[(tracks.length + index) % colors.length], path }));
    setTracks((current) => [...current, ...added]);
    setCurrentTrackId(added[0].id);
    setMusicPlaying(true);
  };
  const addBrowserTracks = (files: FileList | null) => {
    if (!files?.length) return;
    const mobile = isMobileRuntime();
    const selectedFiles = Array.from(files);
    const added = selectedFiles.map((file, index) => ({ id: uid("track"), title: file.name.replace(/\.[^.]+$/, ""), artist: mobile ? "本地音乐" : "本地音乐（本次会话）", duration: 0, color: colors[(tracks.length + index) % colors.length], src: URL.createObjectURL(file), sessionOnly: !mobile, mobileStored: mobile }));
    if (mobile) selectedFiles.forEach((file, index) => void storeMobileAudio(added[index].id, file));
    setTracks((current) => [...current, ...added]);
    setCurrentTrackId(added[0].id);
    setMusicPlaying(true);
  };
  const currentQueue = playbackQueue.length ? playbackQueue : musicLibrary;
  const trackIndex = Math.max(0, currentQueue.findIndex((track) => track.id === currentTrack?.id));
  const advanceTrack = (direction: 1 | -1, automatic = false) => {
    if (!currentQueue.length) return;
    if (automatic && musicPlayMode === "repeat-one") {
      if (audioRef.current) audioRef.current.currentTime = 0;
      setMusicProgress(0);
      setMusicPlaying(true);
      return;
    }
    if (musicPlayMode === "shuffle" && currentQueue.length > 1) {
      const candidates = currentQueue.filter((track) => track.id !== currentTrack?.id);
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      setCurrentTrackId(target.id);
      setMusicProgress(0);
      setMusicPlaying(true);
      return;
    }
    const target = currentQueue[(trackIndex + direction + currentQueue.length) % currentQueue.length];
    if (target) { setCurrentTrackId(target.id); setMusicProgress(0); setMusicPlaying(true); }
  };
  const createPlaylist = (name: string) => {
    const cleanName = name.trim().slice(0, 18);
    if (!cleanName) return;
    const playlist = { id: uid("playlist"), name: cleanName, trackIds: [] };
    setMusicPlaylists((current) => [...current, playlist]);
    setActivePlaylistId(playlist.id);
  };
  const deletePlaylist = (id: string) => {
    setMusicPlaylists((current) => current.filter((playlist) => playlist.id !== id));
    if (activePlaylistId === id) setActivePlaylistId("all");
  };
  const togglePlaylistTrack = (playlistId: string, trackId: string) => setMusicPlaylists((current) => current.map((playlist) => playlist.id === playlistId ? { ...playlist, trackIds: playlist.trackIds.includes(trackId) ? playlist.trackIds.filter((id) => id !== trackId) : [...playlist.trackIds, trackId] } : playlist));
  const removeTrack = (id: string) => {
    const track = tracks.find((item) => item.id === id);
    if (track) setPendingRemoveTrack(track);
  };
  const confirmRemoveTrack = () => {
    const track = pendingRemoveTrack;
    if (!track) return;
    const id = track.id;
    if (track.src?.startsWith("blob:")) URL.revokeObjectURL(track.src);
    if (track.mobileStored) void removeMobileAudio(track.id);
    if (resolvedUrls[track.id]?.startsWith("blob:")) URL.revokeObjectURL(resolvedUrls[track.id]);
    setResolvedUrls((current) => { const next = { ...current }; delete next[id]; return next; });
    const remaining = tracks.filter((item) => item.id !== id);
    setTracks(remaining);
    setMusicPlaylists((current) => current.map((playlist) => ({ ...playlist, trackIds: playlist.trackIds.filter((trackId) => trackId !== id) })));
    if (id === currentTrack?.id) { setCurrentTrackId(remaining[Math.min(trackIndex, remaining.length - 1)]?.id ?? null); setMusicProgress(0); setMusicPlaying(Boolean(remaining.length)); }
    setPendingRemoveTrack(null);
  };

  if (isFloating) return <div className="floating-window-root"><FloatingWidget displayName={displayName} dateLabel={floatingDate} weatherLabel={floatingWeather} todos={todos} setTodos={setTodos} focus={focus} seconds={seconds} onToggleFocus={toggleFocus} track={currentTrack} playing={musicPlaying} progress={musicProgress} duration={musicDuration || currentTrack?.duration || 0} playMode={musicPlayMode} onPlayPause={() => setMusicPlaying(!musicPlaying)} onPrevious={() => advanceTrack(-1)} onNext={() => advanceTrack(1)} onSeek={setMusicProgress} onPlayMode={setMusicPlayMode} /></div>;

  const currentLabel = navItems.find((item) => item.id === activeModule)?.label ?? "设置";
  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => setActiveModule("todos")}><span className="brand-mark"><i /><i /></span><span><strong>{displayName}</strong><small>PERSONAL SPACE</small></span></button>
      <nav className="main-nav" aria-label="主导航"><p className="nav-caption">工作空间</p>{navItems.map((item) => <button key={item.id} className={"nav-item " + (activeModule === item.id ? "active" : "")} onClick={() => setActiveModule(item.id)}><Icon name={item.icon} /><span>{item.label}</span>{item.id === "todos" && <em>{todos.filter((todo) => !todo.completed).length}</em>}</button>)}<button className={"nav-item mobile-settings-nav " + (activeModule === "settings" ? "active" : "")} onClick={() => setActiveModule("settings")}><Icon name="settings" /><span>设置</span></button></nav>
      <div className="sidebar-bottom"><div className="focus-status"><div className={"pulse-dot " + (focus.running ? "live" : focus.awaitingTransition ? "waiting" : "")} /><div><span>{focus.awaitingTransition ? "等待切换" : focus.running ? focus.mode === "focus" ? "正在专注" : "正在休息" : "专注计时"}</span><strong>{Math.floor(seconds / 60).toString().padStart(2, "0")}:{(seconds % 60).toString().padStart(2, "0")}</strong></div><button className="icon-button compact" onClick={toggleFocus}><Icon name={focus.running ? "pause" : focus.awaitingTransition ? "chevron" : "play"} size={15} /></button></div><button className={"nav-item " + (activeModule === "settings" ? "active" : "")} onClick={() => setActiveModule("settings")}><Icon name="settings" /><span>设置</span></button><div className="profile"><div className="avatar">{displayName.slice(0, 1)}</div><div><strong>我的空间</strong><small>本地自动保存</small></div></div><span className="creator-credit">Made by Zijun</span></div>
    </aside>
    <section className="workspace"><header className="topbar"><div><span className="eyebrow">{displayName.toUpperCase()} / {currentLabel}</span><h1>{currentLabel}</h1></div><div className="topbar-actions">{settings.liveWeather && weatherNow && <button className="live-weather-chip" title={`体感 ${Math.round(weatherNow.apparentTemperature)}°C · 湿度 ${weatherNow.humidity}% · 点击进入设置`} onClick={() => setActiveModule("settings")}><Icon name="weather" size={15} /><span><strong>{weatherNow.condition} {Math.round(weatherNow.temperature)}°</strong><small>{weatherNow.label}</small></span></button>}<div className="sync-state"><span /> 本地已保存</div><button className="icon-button" title="打开悬浮待办" onClick={() => void openFloating()}><Icon name="expand" /></button><button className="icon-button" title="切换明暗" onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}><Icon name={themeMode === "dark" ? "sun" : "moon"} /></button></div></header>
      <main className={"content module-" + activeModule}>
        {activeModule === "todos" && <TodosView todos={todos} setTodos={setTodos} timelineLinks={timelineLinks} setTimelineLinks={setTimelineLinks} compactTodoIds={compactTodoIds} setCompactTodoIds={setCompactTodoIds} focus={focus} seconds={seconds} onToggleFocus={toggleFocus} onSetMode={setFocusMode} onTransitionMode={setFocusTransitionMode} onOpenFloating={() => void openFloating()} />}
        {activeModule === "diary" && <DiaryView diaries={diaries} setDiaries={setDiaries} todos={todos} setTodos={setTodos} onOpenTodos={() => setActiveModule("todos")} />}
        {activeModule === "notes" && <NotesView notes={notes} setNotes={setNotes} selectedId={selectedNoteId} setSelectedId={setSelectedNoteId} />}
        {activeModule === "whiteboard" && <WhiteboardsView boards={boards} setBoards={setBoards} selectedId={selectedBoardId} setSelectedId={setSelectedBoardId} />}
        {activeModule === "workflow" && <WorkflowsView workflows={workflows} setWorkflows={setWorkflows} selectedId={selectedWorkflowId} setSelectedId={setSelectedWorkflowId} />}
        {activeModule === "music" && <MusicView displayName={displayName} tracks={musicLibrary} currentTrack={currentTrack} playing={musicPlaying} progress={musicProgress} duration={musicDuration} volume={volume} autoFocus={autoPlayFocus} playlists={musicPlaylists} activePlaylistId={activePlaylistId} playMode={musicPlayMode} onSelect={(id) => { setCurrentTrackId(id); setMusicPlaying(true); }} onPlayPause={() => setMusicPlaying(!musicPlaying)} onPrevious={() => advanceTrack(-1)} onNext={() => advanceTrack(1)} onSeek={(value) => { if (audioRef.current) audioRef.current.currentTime = value; setMusicProgress(value); }} onVolume={setVolume} onAddBrowserFiles={addBrowserTracks} onPickNative={() => void addNativeTracks()} onRemove={removeTrack} onToggleFullscreen={toggleAppFullscreen} onAutoFocus={setAutoPlayFocus} onCreatePlaylist={createPlaylist} onDeletePlaylist={deletePlaylist} onSelectPlaylist={setActivePlaylistId} onTogglePlaylistTrack={togglePlaylistTrack} onPlayMode={setMusicPlayMode} />}
        {activeModule === "assistant" && <AssistantView settings={settings} setSettings={setSettings} todos={todos} focus={focus} weatherNow={weatherNow} onToggleFocus={toggleFocus} />}
        {activeModule === "settings" && <SettingsView themeMode={themeMode} setThemeMode={setThemeMode} themeStyle={themeStyle} setThemeStyle={setThemeStyle} settings={settings} setSettings={setSettings} weatherNow={weatherNow} weatherLoading={weatherLoading} onRefreshWeather={() => void refreshWeather()} onBackup={backup} onRestore={restore} onOpenGuide={() => setGuideOpen(true)} />}
      </main>
      <audio ref={audioRef} src={audioSrc} onTimeUpdate={(event) => setMusicProgress(event.currentTarget.currentTime)} onLoadedMetadata={(event) => { const duration = event.currentTarget.duration || 0; setMusicDuration(duration); if (currentTrack && duration) setTracks((all) => all.map((track) => track.id === currentTrack.id ? { ...track, duration } : track)); }} onEnded={() => advanceTrack(1, true)} />
      {currentTrack && <MiniPlayer track={currentTrack} playing={musicPlaying} progress={musicProgress} duration={musicDuration || currentTrack.duration} volume={volume} playMode={musicPlayMode} onPlay={() => setMusicPlaying(!musicPlaying)} onPrevious={() => advanceTrack(-1)} onNext={() => advanceTrack(1)} onPlayMode={setMusicPlayMode} onSeek={(value) => { if (audioRef.current) audioRef.current.currentTime = value; setMusicProgress(value); }} onOpen={() => setActiveModule("music")} />}
    </section>
    {floatingFallbackOpen && <FloatingWidget displayName={displayName} dateLabel={floatingDate} weatherLabel={floatingWeather} todos={todos} setTodos={setTodos} focus={focus} seconds={seconds} onToggleFocus={toggleFocus} track={currentTrack} playing={musicPlaying} progress={musicProgress} duration={musicDuration || currentTrack?.duration || 0} playMode={musicPlayMode} onPlayPause={() => setMusicPlaying(!musicPlaying)} onPrevious={() => advanceTrack(-1)} onNext={() => advanceTrack(1)} onSeek={(value) => { if (audioRef.current) audioRef.current.currentTime = value; setMusicProgress(value); }} onPlayMode={setMusicPlayMode} fallbackClose={() => setFloatingFallbackOpen(false)} />}
    {guideOpen && <OnboardingGuide displayName={displayName} onRename={(name) => setSettings((current) => ({ ...current, displayName: name.trim().slice(0, 16) || current.displayName }))} onClose={(dontShowAgain) => { if (dontShowAgain) setSettings((current) => ({ ...current, showOnboarding: false })); setGuideOpen(false); }} />}
    {pendingRemoveTrack && <AppConfirmDialog title={`移除“${pendingRemoveTrack.title}”？`} description={`只会从${displayName}音乐库中移除，电脑里的原音乐文件不会被删除。`} confirmLabel="移除音乐" onConfirm={confirmRemoveTrack} onClose={() => setPendingRemoveTrack(null)} />}
    {focusNotice && <aside className={"focus-notice " + (focusNotice.manual ? "manual" : "auto")} role="status" aria-live="assertive"><span className="focus-notice-orb"><Icon name="timer" size={18} /></span><div><small>{focusNotice.manual ? "需要你的确认" : "已自动切换"}</small><strong>{focusNotice.title}</strong><p>{focusNotice.description}</p></div><div className="focus-notice-actions">{focusNotice.manual && <button className="primary-button" onClick={toggleFocus}>立即切换</button>}<button className="icon-button" title="关闭提醒" onClick={() => setFocusNotice(null)}><Icon name="close" size={15} /></button></div></aside>}
  </div>;
}

function MiniPlayer({ track, playing, progress, duration, volume, playMode, onPlay, onPrevious, onNext, onPlayMode, onSeek, onOpen }: { track: Track; playing: boolean; progress: number; duration: number; volume: number; playMode: MusicPlayMode; onPlay: () => void; onPrevious: () => void; onNext: () => void; onPlayMode: (mode: MusicPlayMode) => void; onSeek: (value: number) => void; onOpen: () => void }) {
  const modes = [{ id: "loop", icon: "repeat", label: "列表循环" }, { id: "repeat-one", icon: "repeatOne", label: "单曲循环" }, { id: "shuffle", icon: "shuffle", label: "随机播放" }] as const;
  return <footer className="mini-player"><button className="mini-track" onClick={onOpen}><span style={{ background: track.color }}><Icon name="music" size={16} /></span><div><strong>{track.title}</strong><small>{track.artist}</small></div></button><div className="mini-controls"><div className="mini-mode-switch">{modes.map((mode) => <button key={mode.id} className={playMode === mode.id ? "active" : ""} title={mode.label} aria-label={mode.label} onClick={() => onPlayMode(mode.id)}><Icon name={mode.icon} size={13} /></button>)}</div><button title="上一首" aria-label="底部上一首" onClick={onPrevious}><Icon name="prev" size={15} /></button><button className="mini-play" title={playing ? "暂停" : "播放"} onClick={onPlay}><Icon name={playing ? "pause" : "play"} size={15} /></button><button title="下一首" aria-label="底部下一首" onClick={onNext}><Icon name="next" size={15} /></button></div><div className="mini-progress"><input aria-label="底部音乐进度" type="range" min="0" max={Math.max(duration, 1)} step=".1" value={Math.min(progress, Math.max(duration, 1))} onChange={(event) => onSeek(Number(event.target.value))} /><span>{formatAudioTime(progress)} / {formatAudioTime(duration)}</span></div><div className="mini-volume"><Icon name="volume" size={15} /><span>{Math.round(volume * 100)}%</span></div></footer>;
}

export default App;
