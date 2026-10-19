import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type SetStateAction } from "react";
import type { TimelineLink, TimelineLinkControl, TimelineLinkManual, TimelineLinkSide, Todo } from "../models";
import { localDateKey } from "../models";
import { Icon } from "../Icon";
import { isDesktopRuntime, setAppFullscreen } from "../desktop";
import { createPortal } from "react-dom";
import { ThemedDatePicker } from "../components/ThemedDatePicker";
import { autoRoute, controlledPath, moveSegment, nearestSegment, outerPoint, pathFor, portPoint, restoreManual, restoreManualParts, routeThroughLane, sides, type CardRect } from "./timelineRouting";

type Props = {
  todos: Todo[];
  links: TimelineLink[];
  setLinks: Dispatch<SetStateAction<TimelineLink[]>>;
  compactTodoIds: number[];
  setCompactTodoIds: Dispatch<SetStateAction<number[]>>;
  todayKey: string;
  nowMs: number;
  onEdit: (todo: Todo | null, status?: Todo["status"], date?: string) => void;
  onComplete: (todo: Todo) => void;
  onReceivedFeedback: (todo: Todo) => void;
  onDelete: (todo: Todo) => void;
};

type Zoom = number;
type AxisPlacement = "top" | "center";
type PeriodView = "week" | "month" | "year";
type OverviewPeriod = "all" | "week" | "month" | "year" | "custom";
type LinkPoint = { x: number; y: number };
type VisibleLink = TimelineLink & { fromSide: TimelineLinkSide; toSide: TimelineLinkSide; path: string; points: LinkPoint[]; controls: TimelineLinkControl[] };
const linkSides = sides;
const zoomLevels = [
  { name: "全年 · 总览", width: 5, scale: .7, preview: 0 },
  { name: "年度 · 总览", width: 8, scale: .7, preview: 0 },
  { name: "季度 · 总览", width: 12, scale: .7, preview: 0 },
  { name: "季度 · 日期", width: 18, scale: .7, preview: 0 },
  { name: "月度 · 日期", width: 27, scale: .7, preview: 0 },
  { name: "月度 · 节点", width: 40, scale: .7, preview: 0 },
  { name: "双周 · 节点", width: 58, scale: .7, preview: 0 },
  { name: "双周 · 概览", width: 84, scale: .74, preview: 0 },
  { name: "逐日 · 概览", width: 112, scale: .77, preview: 1 },
  { name: "远景 · 宽视野", width: 144, scale: .8, preview: 2 },
  { name: "宽景 · 更多日期", width: 176, scale: .86, preview: 2 },
  { name: "中景 · 轻松浏览", width: 208, scale: .93, preview: 2 },
  { name: "标准 · 看日程", width: 248, scale: 1, preview: 2 },
  { name: "近景 · 看细节", width: 336, scale: 1.08, preview: 3 },
] as const;
const defaultZoom = 12;
const normalMinimumZoom = 9;
const horizonPastDays = 14;
const horizonFutureDays = 90;

const momentFor = (todo: Todo) => todo.status === "waiting" ? todo.followUpAt ?? "" : todo.planDate ? todo.planDate + "T" + todo.time : "";
const dayNumber = (date: string) => Date.parse(date + "T00:00:00Z") / 86_400_000;
const shortDate = (date: string) => {
  const day = new Date(date + "T12:00:00");
  return day.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
};
const linkKey = (link: Pick<TimelineLink, "fromId" | "toId">) => `${link.fromId}:${link.toId}`;
const hitCardAt = (x: number, y: number) => {
  const elements = document.elementsFromPoint(x, y);
  const card = elements.map((element) => element.closest<HTMLElement>(".timeline-track .time-branch-card[data-todo-id]")).find(Boolean) ?? null;
  const port = elements.map((element) => element.closest<HTMLElement>(".timeline-link-port[data-side]")).find((element) => element && element.closest(".time-branch-card") === card) ?? null;
  let side = port?.dataset.side as TimelineLinkSide | undefined;
  if (card && !side) {
    const rect = card.getBoundingClientRect();
    const edges = [
      { side: "top" as const, distance: Math.abs(y - rect.top) },
      { side: "right" as const, distance: Math.abs(x - rect.right) },
      { side: "bottom" as const, distance: Math.abs(y - rect.bottom) },
      { side: "left" as const, distance: Math.abs(x - rect.left) },
    ].sort((a, b) => a.distance - b.distance);
    if (edges[0].distance <= 28) side = edges[0].side;
  }
  return { card, side: side && linkSides.includes(side) ? side : undefined };
};
const previewPath = (start: LinkPoint, end: LinkPoint, side?: TimelineLinkSide) => {
  if (!side) { const mid = (start.x + end.x) / 2; return pathFor([start, { x: mid, y: start.y }, { x: mid, y: end.y }, end]); }
  const outer = outerPoint(start, side);
  return side === "left" || side === "right"
    ? pathFor([start, outer, { x: outer.x, y: end.y }, end])
    : pathFor([start, outer, { x: end.x, y: outer.y }, end]);
};
const nodeContentLeft = (viewport: HTMLElement, node: HTMLElement) => viewport.scrollLeft + node.getBoundingClientRect().left - viewport.getBoundingClientRect().left;

export function TodoTimeline({ todos, links, setLinks, compactTodoIds, setCompactTodoIds, todayKey, nowMs, onEdit, onComplete, onReceivedFeedback, onDelete }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const unscheduledRef = useRef<HTMLElement>(null);
  const focusedDateRef = useRef(todayKey);
  const focusedTodoIdRef = useRef<number | null>(null);
  const fullscreenAnchorRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const wheelTimeRef = useRef(0);
  const zoomRef = useRef<Zoom>(defaultZoom);
  const normalZoomRef = useRef<Zoom>(defaultZoom);
  const wasFullscreenRef = useRef(false);
  const zoomAnchorRef = useRef<{ date: string; x: number; ratio: number; offset: number } | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; scrollLeft: number; scrollTop: number; verticalTarget: HTMLElement } | null>(null);
  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);
  const appliedTopSpacerRef = useRef<number | null>(null);
  const linkDragCleanupRef = useRef<(() => void) | null>(null);
  const linkNoticeTimerRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState<Zoom>(defaultZoom);
  const [fullscreen, setFullscreen] = useState(false);
  const [periodView, setPeriodView] = useState<PeriodView>("week");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [horizonCenter, setHorizonCenter] = useState(todayKey);
  const [dateJump, setDateJump] = useState(todayKey);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchIndex, setSearchIndex] = useState(0);
  const [highlightedTodoId, setHighlightedTodoId] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [axisPlacement, setAxisPlacement] = useState<AxisPlacement>(() => {
    try { return window.localStorage.getItem("asheng-timeline-axis") === "center" ? "center" : "top"; }
    catch { return "top"; }
  });
  const [selectedTodoId, setSelectedTodoId] = useState<number | null>(null);
  const [activeTodoId, setActiveTodoId] = useState<number | null>(null);
  const [pendingDeleteTodoId, setPendingDeleteTodoId] = useState<number | null>(null);
  const [dateContextMenu, setDateContextMenu] = useState<{ date: string; x: number; y: number } | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(() => {
    try { return window.localStorage.getItem("asheng-timeline-overview") === "open"; }
    catch { return false; }
  });
  const [overviewPeriod, setOverviewPeriod] = useState<OverviewPeriod>(() => {
    try { const stored = window.localStorage.getItem("asheng-timeline-overview-period"); return stored === "week" || stored === "month" || stored === "year" || stored === "custom" ? stored : "all"; }
    catch { return "all"; }
  });
  const [overviewStart, setOverviewStart] = useState(() => {
    try { const stored = window.localStorage.getItem("asheng-timeline-overview-start"); return stored && /^\d{4}-\d{2}-\d{2}$/.test(stored) ? stored : todayKey; }
    catch { return todayKey; }
  });
  const [overviewEnd, setOverviewEnd] = useState(() => {
    try { const stored = window.localStorage.getItem("asheng-timeline-overview-end"); return stored && /^\d{4}-\d{2}-\d{2}$/.test(stored) ? stored : todayKey; }
    catch { return todayKey; }
  });
  const [collapsedDates, setCollapsedDates] = useState<Set<string>>(() => new Set());
  const [expandedCompactDates, setExpandedCompactDates] = useState<Set<string>>(() => new Set());
  const [expandedFarDates, setExpandedFarDates] = useState<Set<string>>(() => new Set());
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [visibleLinks, setVisibleLinks] = useState<VisibleLink[]>([]);
  const [selectedLinkKey, setSelectedLinkKey] = useState<string | null>(null);
  const [selectedLinkPosition, setSelectedLinkPosition] = useState<LinkPoint | null>(null);
  const [manualDraft, setManualDraft] = useState<{ key: string; manual: TimelineLinkManual } | null>(null);
  const [endpointPreview, setEndpointPreview] = useState<{ start: LinkPoint; end: LinkPoint } | null>(null);
  const [endpointDragging, setEndpointDragging] = useState(false);
  const [dragLine, setDragLine] = useState<{ fromId: number; side: TimelineLinkSide; start: LinkPoint; end: LinkPoint } | null>(null);
  const [linkModeId, setLinkModeId] = useState<number | null>(null);
  const [linkNotice, setLinkNotice] = useState("");
  const [pendingLinkTarget, setPendingLinkTarget] = useState<number | null>(null);
  const level = zoomLevels[zoom];
  const farOverview = fullscreen && zoom < normalMinimumZoom;
  const topLinkSpacer = useMemo(() => {
    let highestPoint = Infinity;
    for (const link of visibleLinks) for (const point of link.points) highestPoint = Math.min(highestPoint, point.y);
    return highestPoint < 180 ? Math.ceil(180 - highestPoint) : 0;
  }, [visibleLinks]);

  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { if (searchOpen) window.requestAnimationFrame(() => searchInputRef.current?.focus()); }, [searchOpen]);
  useEffect(() => {
    if (wasFullscreenRef.current && !fullscreen) {
      zoomRef.current = normalZoomRef.current;
      setZoom(normalZoomRef.current);
    }
    wasFullscreenRef.current = fullscreen;
  }, [fullscreen]);
  useEffect(() => { setPendingLinkTarget(null); }, [selectedTodoId]);

  useEffect(() => {
    if (activeTodoId !== null && !todos.some((todo) => todo.id === activeTodoId)) setActiveTodoId(null);
  }, [activeTodoId, todos]);

  useEffect(() => {
    if (!dateContextMenu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest(".timeline-date-context-menu"))) setDateContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setDateContextMenu(null); };
    document.addEventListener("pointerdown", closeOnOutside, true);
    document.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("scroll", closeContextMenu, true);
    function closeContextMenu() { setDateContextMenu(null); }
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside, true);
      document.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("scroll", closeContextMenu, true);
    };
  }, [dateContextMenu]);

  useEffect(() => {
    if (activeTodoId === null || selectedTodoId !== null || selectedLinkKey !== null || pendingDeleteTodoId !== null) return;
    const deleteSelected = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable], .app-dialog, .timeline-item-dialog")) return;
      const todo = todos.find((item) => item.id === activeTodoId);
      if (!todo) return;
      event.preventDefault();
      event.stopPropagation();
      setActiveTodoId(null);
      onDelete(todo);
    };
    document.addEventListener("keydown", deleteSelected, true);
    return () => document.removeEventListener("keydown", deleteSelected, true);
  }, [activeTodoId, selectedTodoId, selectedLinkKey, pendingDeleteTodoId, todos, onDelete]);

  useEffect(() => {
    if (pendingDeleteTodoId === null) return;
    if (!todos.some((todo) => todo.id === pendingDeleteTodoId)) { setPendingDeleteTodoId(null); return; }
    const frame = window.requestAnimationFrame(() => deleteCancelRef.current?.focus());
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setPendingDeleteTodoId(null);
    };
    document.addEventListener("keydown", onEscape, true);
    return () => { window.cancelAnimationFrame(frame); document.removeEventListener("keydown", onEscape, true); };
  }, [pendingDeleteTodoId, todos]);

  useEffect(() => () => {
    linkDragCleanupRef.current?.();
    if (linkNoticeTimerRef.current !== null) window.clearTimeout(linkNoticeTimerRef.current);
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem("asheng-timeline-overview", overviewOpen ? "open" : "closed"); }
    catch { /* Storage may be disabled in a preview window. */ }
  }, [overviewOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem("asheng-timeline-overview-period", overviewPeriod);
      window.localStorage.setItem("asheng-timeline-overview-start", overviewStart);
      window.localStorage.setItem("asheng-timeline-overview-end", overviewEnd);
    } catch { /* Storage may be disabled in a preview window. */ }
  }, [overviewPeriod, overviewStart, overviewEnd]);

  useEffect(() => {
    try { window.localStorage.setItem("asheng-timeline-axis", axisPlacement); }
    catch { /* Storage may be disabled in a preview window. */ }
  }, [axisPlacement]);

  useEffect(() => {
    if (selectedTodoId === null) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => modalCloseRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedTodoId(null);
      } else if (event.key === "Delete" && !(event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']"))) {
        const todo = todos.find((item) => item.id === selectedTodoId);
        if (!todo) return;
        event.preventDefault();
        event.stopPropagation();
        setSelectedTodoId(null);
        onDelete(todo);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus?.focus();
    };
  }, [selectedTodoId, todos, onDelete]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.shiftKey && !event.ctrlKey) {
        event.preventDefault();
        viewport.scrollLeft += event.deltaY || event.deltaX;
        return;
      }
      if (!event.ctrlKey) {
        event.preventDefault();
        viewport.scrollTop += event.deltaY;
        viewport.scrollLeft += event.deltaX;
        return;
      }
      event.preventDefault();
      if (!fullscreen && periodView !== "week") return;
      if (Math.abs(event.deltaY) < 2) return;
      const next = Math.max(fullscreen ? 0 : normalMinimumZoom, Math.min(zoomLevels.length - 1, zoomRef.current + (event.deltaY < 0 ? 1 : -1))) as Zoom;
      if (next === zoomRef.current) return;
      const now = performance.now();
      if (now - wheelTimeRef.current < 145) return;
      wheelTimeRef.current = now;
      const viewportRect = viewport.getBoundingClientRect();
      const hovered = event.target instanceof Element ? event.target.closest<HTMLElement>(".timeline-date-node") : null;
      const nearest = hovered ?? [...viewport.querySelectorAll<HTMLElement>(".timeline-date-node")].reduce<HTMLElement | null>((best, node) => {
        const rect = node.getBoundingClientRect();
        const distance = Math.max(0, rect.left - event.clientX, event.clientX - rect.right);
        if (!best) return node;
        const bestRect = best.getBoundingClientRect();
        return distance < Math.max(0, bestRect.left - event.clientX, event.clientX - bestRect.right) ? node : best;
      }, null);
      if (nearest?.dataset.date) {
        const rect = nearest.getBoundingClientRect();
        const relativeX = event.clientX - rect.left;
        const ratio = Math.max(0, Math.min(1, relativeX / rect.width));
        focusedDateRef.current = nearest.dataset.date;
        zoomAnchorRef.current = {
          date: nearest.dataset.date,
          x: event.clientX - viewportRect.left,
          ratio,
          offset: relativeX - rect.width * ratio,
        };
      }
      zoomRef.current = next;
      setZoom(next);
    };
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [fullscreen, periodView]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".app-dialog-backdrop, .timeline-item-backdrop")) {
        void toggleFullscreen();
      }
    };
    const onFullscreenChange = () => {
      if (!isDesktopRuntime() && !document.fullscreenElement) setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      void setAppFullscreen(false).catch(() => undefined);
    };
  }, [fullscreen]);

  const captureVisibleDate = () => {
    const viewport = viewportRef.current;
    if (!viewport) return focusedDateRef.current;
    const bounds = viewport.getBoundingClientRect();
    const focusedCard = focusedTodoIdRef.current === null ? null : viewport.querySelector<HTMLElement>(`[data-todo-id="${focusedTodoIdRef.current}"]`);
    if (focusedCard) {
      const rect = focusedCard.getBoundingClientRect();
      if (rect.right > bounds.left && rect.left < bounds.right && rect.bottom > bounds.top && rect.top < bounds.bottom) {
        const todo = todos.find((item) => item.id === focusedTodoIdRef.current);
        const date = todo && momentFor(todo).slice(0, 10);
        if (date) return date;
      }
    }
    const centerX = bounds.left + bounds.width / 2;
    const visible = [...viewport.querySelectorAll<HTMLElement>(".timeline-date-node[data-date]")].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.right > bounds.left && rect.left < bounds.right;
    });
    const centered = visible.reduce<HTMLElement | null>((best, node) => {
      if (!best) return node;
      const distance = Math.abs(node.getBoundingClientRect().left + node.getBoundingClientRect().width / 2 - centerX);
      const bestDistance = Math.abs(best.getBoundingClientRect().left + best.getBoundingClientRect().width / 2 - centerX);
      return distance < bestDistance ? node : best;
    }, null);
    if (!centered?.dataset.date) return focusedDateRef.current;
    const currentNodeDate = !fullscreen && periodView === "year" ? focusedDateRef.current.slice(0, 7) + "-01" : focusedDateRef.current;
    if (currentNodeDate === centered.dataset.date) return focusedDateRef.current;
    const visibleCard = [...centered.querySelectorAll<HTMLElement>(".time-branch-card[data-todo-id]")].find((card) => {
      const rect = card.getBoundingClientRect();
      return rect.bottom > bounds.top && rect.top < bounds.bottom;
    });
    const todo = visibleCard && todos.find((item) => item.id === Number(visibleCard.dataset.todoId));
    return todo ? momentFor(todo).slice(0, 10) || centered.dataset.date : centered.dataset.date;
  };

  const toggleFullscreen = async () => {
    const next = !fullscreen;
    focusedDateRef.current = captureVisibleDate();
    fullscreenAnchorRef.current = focusedDateRef.current;
    if (next) {
      normalZoomRef.current = zoom;
      if (detailDate) focusedDateRef.current = detailDate;
      fullscreenAnchorRef.current = focusedDateRef.current;
    } else {
      const date = new Date(focusedDateRef.current + "T12:00:00");
      const today = new Date(todayKey + "T12:00:00");
      setHorizonCenter(focusedDateRef.current);
      if (periodView === "month") setPeriodOffset((date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth());
      if (periodView === "year") setPeriodOffset(date.getFullYear() - today.getFullYear());
    }
    // Compact-view expansions stay expanded when only the canvas view changes.
    if (next && (detailDate || expandedCompactDates.size)) setCollapsedDates((previous) => {
      const updated = new Set(previous);
      if (detailDate) updated.delete(detailDate);
      expandedCompactDates.forEach((date) => updated.delete(date));
      return updated;
    });
    if (!next) {
      zoomRef.current = normalZoomRef.current;
      setZoom(normalZoomRef.current);
    }
    try { await setAppFullscreen(next); }
    catch (error) { console.warn("时间轴无法切换系统全屏，保留应用内全屏", error); }
    setFullscreen(next);
  };

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || event.button !== 0 || (event.target as HTMLElement).closest("button, input, select, textarea, a, .timeline-canvas-detail, .time-branch-card")) return;
    const verticalTarget = event.currentTarget;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, scrollLeft: event.currentTarget.scrollLeft, scrollTop: verticalTarget.scrollTop, verticalTarget };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  };
  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const maxX = Math.max(0, event.currentTarget.scrollWidth - event.currentTarget.clientWidth);
    const maxY = Math.max(0, drag.verticalTarget.scrollHeight - drag.verticalTarget.clientHeight);
    event.currentTarget.scrollLeft = Math.max(0, Math.min(maxX, drag.scrollLeft - (event.clientX - drag.startX)));
    drag.verticalTarget.scrollTop = Math.max(0, Math.min(maxY, drag.scrollTop - (event.clientY - drag.startY)));
  };
  const stopPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const timeline = useMemo(() => {
    const dated = new Map<string, Todo[]>();
    const base = new Date(todayKey + "T12:00:00");
    const rangeCenter = new Date(horizonCenter + "T12:00:00");
    const selectedYear = fullscreen ? Number(focusedDateRef.current.slice(0, 4)) || base.getFullYear()
      : periodView === "year" ? base.getFullYear() + periodOffset
      : periodView === "month" ? new Date(base.getFullYear(), base.getMonth() + periodOffset, 1).getFullYear()
        : base.getFullYear();
    const first = fullscreen ? new Date(selectedYear, 0, 1, 12) : new Date(rangeCenter);
    const last = fullscreen ? new Date(selectedYear + 1, 2, 31, 12) : new Date(rangeCenter);
    if (!fullscreen) {
      first.setDate(rangeCenter.getDate() - horizonPastDays);
      last.setDate(rangeCenter.getDate() + horizonFutureDays);
    }
    for (const day = new Date(first); day <= last; day.setDate(day.getDate() + 1)) {
      dated.set(localDateKey(day), []);
    }
    // Keep the date the user was inspecting available when changing zoom levels.
    if (!dated.has(focusedDateRef.current)) dated.set(focusedDateRef.current, []);

    const unscheduled: Todo[] = [];
    let overdueCount = 0;
    let waitingCount = 0;
    let firstOverdueDate: string | undefined;
    let firstWaitingDate: string | undefined;
    let firstActionDate: string | undefined;
    const upcoming: Todo[] = [];

    for (const todo of todos) {
      const moment = momentFor(todo);
      const date = moment?.slice(0, 10);
      if (!todo.completed) {
        if (todo.status === "waiting") waitingCount++;
        if (date) {
          upcoming.push(todo);
          if (new Date(moment).getTime() < nowMs) {
            overdueCount++;
            if (!firstOverdueDate || date < firstOverdueDate) firstOverdueDate = date;
          }
          if (todo.status === "waiting" && (!firstWaitingDate || date < firstWaitingDate)) firstWaitingDate = date;
          if (todo.status === "action" && (!firstActionDate || date < firstActionDate)) firstActionDate = date;
        }
      }
      if (!date) { unscheduled.push(todo); continue; }
      dated.set(date, [...(dated.get(date) ?? []), todo]);
    }

    return {
      days: [...dated.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => ({
        date,
        items: items.sort((a, b) => (Date.parse(momentFor(a)) || 0) - (Date.parse(momentFor(b)) || 0) || a.id - b.id),
      })),
      unscheduled,
      overdueCount,
      waitingCount,
      actionCount: todos.filter((todo) => !todo.completed && todo.status === "action").length,
      completedCount: todos.filter((todo) => todo.completed).length,
      firstOverdueDate,
      firstWaitingDate,
      firstActionDate,
      upcoming: upcoming.sort((a, b) => (momentFor(a) ?? "").localeCompare(momentFor(b) ?? "")).slice(0, 3),
    };
  }, [todos, todayKey, horizonCenter, nowMs, fullscreen, periodView, periodOffset]);

  const displayNodes = useMemo(() => {
    if (fullscreen || periodView === "week") return timeline.days;
    const byDate = new Map(timeline.days.map((day) => [day.date, day.items]));
    const base = new Date(todayKey + "T12:00:00");
    if (periodView === "month") {
      const first = new Date(base.getFullYear(), base.getMonth() + periodOffset, 1, 12);
      const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      return Array.from({ length: lastDay }, (_, index) => {
        const date = localDateKey(new Date(first.getFullYear(), first.getMonth(), index + 1, 12));
        return { date, items: byDate.get(date) ?? [] };
      });
    }
    const year = base.getFullYear() + periodOffset;
    return Array.from({ length: 12 }, (_, month) => {
      const date = localDateKey(new Date(year, month, 1, 12));
      const prefix = date.slice(0, 7);
      return { date, items: timeline.days.filter((day) => day.date.startsWith(prefix)).flatMap((day) => day.items) };
    });
  }, [fullscreen, periodView, periodOffset, timeline.days, todayKey]);

  const overview = useMemo(() => {
    const today = new Date(todayKey + "T12:00:00");
    let start = "";
    let end = "";
    if (overviewPeriod === "week") {
      const first = new Date(today);
      first.setDate(first.getDate() - (first.getDay() + 6) % 7);
      const last = new Date(first);
      last.setDate(last.getDate() + 6);
      start = localDateKey(first);
      end = localDateKey(last);
    } else if (overviewPeriod === "month") {
      start = localDateKey(new Date(today.getFullYear(), today.getMonth(), 1, 12));
      end = localDateKey(new Date(today.getFullYear(), today.getMonth() + 1, 0, 12));
    } else if (overviewPeriod === "year") {
      start = `${today.getFullYear()}-01-01`;
      end = `${today.getFullYear()}-12-31`;
    } else if (overviewPeriod === "custom") {
      start = overviewStart <= overviewEnd ? overviewStart : overviewEnd;
      end = overviewStart <= overviewEnd ? overviewEnd : overviewStart;
    }
    // A completed task stays on its scheduled/follow-up day, not its completion day.
    const items = todos.filter((todo) => {
      if (overviewPeriod === "all") return true;
      const date = momentFor(todo).slice(0, 10);
      return date >= start && date <= end;
    });
    const open = items.filter((todo) => !todo.completed);
    const datedOpen = open.filter((todo) => momentFor(todo)).sort((a, b) => momentFor(a).localeCompare(momentFor(b)) || a.id - b.id);
    const overdue = datedOpen.filter((todo) => Date.parse(momentFor(todo)) < nowMs);
    const firstAction = datedOpen.find((todo) => todo.status === "action");
    const firstWaiting = datedOpen.find((todo) => todo.status === "waiting");
    return {
      start, end, total: items.length,
      actionCount: open.filter((todo) => todo.status === "action").length,
      waitingCount: open.filter((todo) => todo.status === "waiting").length,
      completedCount: items.filter((todo) => todo.completed).length,
      overdueCount: overdue.length,
      firstActionDate: firstAction && momentFor(firstAction).slice(0, 10),
      firstWaitingDate: firstWaiting && momentFor(firstWaiting).slice(0, 10),
      firstOverdueDate: overdue[0] && momentFor(overdue[0]).slice(0, 10),
      upcoming: datedOpen.slice(0, 3),
      undatedCount: todos.filter((todo) => !todo.completed && !momentFor(todo)).length,
    };
  }, [todos, todayKey, nowMs, overviewPeriod, overviewStart, overviewEnd]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || !links.length || farOverview) { setVisibleLinks((current) => current.length ? [] : current); return; }
    let frame = 0;
    const update = () => {
      const trackRect = track.getBoundingClientRect();
      const cards: CardRect[] = [...track.querySelectorAll<HTMLElement>(".time-branch-card[data-todo-id]")].map((card) => {
        const rect = card.getBoundingClientRect();
        return { id: Number(card.dataset.todoId), left: rect.left - trackRect.left, top: rect.top - trackRect.top, right: rect.right - trackRect.left, bottom: rect.bottom - trackRect.top };
      });
      const occupied: LinkPoint[][] = [];
      const next = links.flatMap((link): VisibleLink[] => {
        const fromCard = cards.find((card) => card.id === link.fromId);
        const toCard = cards.find((card) => card.id === link.toId);
        if (!fromCard || !toCard) return [];
        const fromChoices = link.fromFixed === false || !link.fromSide ? linkSides : [link.fromSide];
        const toChoices = link.toFixed === true && link.toSide ? [link.toSide] : linkSides;
        const auto = autoRoute(cards, link.fromId, link.toId, fromChoices, toChoices, occupied);
        if (!auto) return [];
        const fromSide = auto.fromSide, toSide = auto.toSide;
        const points = link.manual ? restoreManual(link.manual, portPoint(fromCard, fromSide), portPoint(toCard, toSide)) : auto.points;
        occupied.push(points);
        const controls = link.manual?.base && link.manual.controls?.length
          ? restoreManualParts(link.manual, points[0], points[points.length - 1]).controls : [];
        return [{ ...link, fromSide, toSide, points, controls, path: pathFor(points) }];
      });
      setVisibleLinks((current) => current.length === next.length && current.every((link, index) => link.fromId === next[index].fromId && link.toId === next[index].toId && link.path === next[index].path && link.style === next[index].style && JSON.stringify(link.controls) === JSON.stringify(next[index].controls)) ? current : next);
    };
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.querySelectorAll<HTMLElement>(".time-branch-card").forEach((card) => observer.observe(card));
    window.addEventListener("resize", update);
    const started = performance.now();
    const follow = () => { update(); if (performance.now() - started < 460) frame = window.requestAnimationFrame(follow); };
    frame = window.requestAnimationFrame(follow);
    return () => { window.cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", update); };
  }, [links, timeline.days, zoom, collapsedDates, expandedCompactDates, expandedFarDates, compactTodoIds, fullscreen, periodView, farOverview]);

  useEffect(() => {
    if (!farOverview) return;
    setSelectedLinkKey(null);
    setSelectedLinkPosition(null);
    setLinkModeId(null);
  }, [farOverview]);

  useEffect(() => {
    if (!selectedLinkKey) return;
    if (!links.some((link) => linkKey(link) === selectedLinkKey)) { setSelectedLinkKey(null); setSelectedLinkPosition(null); return; }
    const onDelete = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable], .app-dialog, .timeline-item-dialog")) return;
      event.preventDefault();
      setLinks((current) => current.filter((link) => linkKey(link) !== selectedLinkKey));
      setSelectedLinkKey(null);
      setSelectedLinkPosition(null);
    };
    window.addEventListener("keydown", onDelete);
    return () => window.removeEventListener("keydown", onDelete);
  }, [selectedLinkKey, links, setLinks]);

  const startSegmentDrag = (link: VisibleLink, segment: number, event: ReactPointerEvent<SVGElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    linkDragCleanupRef.current?.();
    setSelectedLinkKey(linkKey(link));
    setSelectedLinkPosition(null);
    const pointerId = event.pointerId;
    const captureTarget = trackRef.current;
    captureTarget?.setPointerCapture(pointerId);
    const origin = { x: event.clientX, y: event.clientY };
    const original = link.points;
    const parts = link.manual?.base && link.controls.length
      ? restoreManualParts(link.manual, original[0], original[original.length - 1]) : null;
    const segmentMiddle = { x: (original[segment].x + original[segment + 1].x) / 2, y: (original[segment].y + original[segment + 1].y) / 2 };
    const dragSegment = parts ? nearestSegment(parts.base, segmentMiddle).index : segment;
    const dragPoints = parts?.base ?? original;
    const horizontal = Math.abs(dragPoints[dragSegment].y - dragPoints[dragSegment + 1].y) < .2;
    let latest: TimelineLinkManual = { start: original[0], end: original[original.length - 1], points: original };
    let moved = false;
    const key = linkKey(link);
    const save = () => {
      if (!moved) return;
      setLinks((current) => current.map((item) => linkKey(item) === key ? { ...item, fromSide: link.fromSide, toSide: link.toSide, fromFixed: true, toFixed: true, route: undefined, manual: latest } : item));
    };
    const move = (moving: PointerEvent) => {
      if (moving.pointerId !== pointerId) return;
      const delta = horizontal ? moving.clientY - origin.y : moving.clientX - origin.x;
      if (Math.abs(delta) < 3) return;
      moved = true;
      const base = moveSegment(dragPoints, dragSegment, delta);
      latest = parts ? { start: original[0], end: original[original.length - 1], base, controls: parts.controls, points: controlledPath(base, parts.controls) }
        : { start: original[0], end: original[original.length - 1], points: base };
      setManualDraft({ key, manual: latest });
      save();
    };
    const finish = (ending: PointerEvent) => {
      if (ending.pointerId !== pointerId) return;
      cleanup();
      save();
      setManualDraft(null);
    };
    const cancel = () => { cleanup(); save(); setManualDraft(null); };
    const cleanup = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", finish); window.removeEventListener("pointercancel", cancel); window.removeEventListener("blur", cancel); if (captureTarget?.hasPointerCapture(pointerId)) captureTarget.releasePointerCapture(pointerId); linkDragCleanupRef.current = null; };
    linkDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
  };

  const selectOrDragLink = (link: VisibleLink, event: ReactPointerEvent<SVGPathElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setActiveTodoId(null);
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds) return;
    if (selectedLinkKey !== linkKey(link)) {
      setSelectedLinkKey(linkKey(link));
      setSelectedLinkPosition({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
      return;
    }
    const cursor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    let nearest = 0, distance = Infinity;
    for (let index = 0; index < link.points.length - 1; index++) {
      const a = link.points[index], b = link.points[index + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const ratio = Math.max(0, Math.min(1, ((cursor.x - a.x) * dx + (cursor.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const score = Math.hypot(cursor.x - a.x - ratio * dx, cursor.y - a.y - ratio * dy);
      if (score < distance) { distance = score; nearest = index; }
    }
    startSegmentDrag(link, nearest, event);
  };

  const addLinkControl = (link: VisibleLink, event: ReactMouseEvent<SVGGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const cursor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const first = link.points[0], last = link.points[link.points.length - 1];
    const parts = link.manual?.base && link.manual.controls?.length
      ? restoreManualParts(link.manual, first, last) : { base: link.points, controls: [] as TimelineLinkControl[] };
    if (parts.controls.length >= 32) { showLinkNotice("这条连线的控制点已达到上限"); return; }
    const nearest = nearestSegment(parts.base, cursor);
    const controls = [...parts.controls, { segment: nearest.index, point: nearest.point }];
    const points = controlledPath(parts.base, controls);
    if (points.length > 256) { showLinkNotice("这条连线的路径太复杂，无法继续添加控制点"); return; }
    const manual: TimelineLinkManual = { start: first, end: last, base: parts.base, controls, points };
    setLinks((current) => current.map((item) => linkKey(item) === linkKey(link)
      ? { ...item, fromSide: link.fromSide, toSide: link.toSide, fromFixed: true, toFixed: true, route: undefined, manual } : item));
    setSelectedLinkKey(linkKey(link));
    setSelectedLinkPosition(cursor);
  };

  const startControlDrag = (link: VisibleLink, controlIndex: number, event: ReactPointerEvent<SVGCircleElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    linkDragCleanupRef.current?.();
    const track = trackRef.current;
    if (!track || !link.manual) return;
    const pointerId = event.pointerId;
    track.setPointerCapture(pointerId);
    const first = link.points[0], last = link.points[link.points.length - 1];
    const { base, controls } = restoreManualParts(link.manual, first, last);
    const key = linkKey(link);
    let latest = controls;
    let moved = false;
    const save = () => {
      if (!moved) return;
      const manual: TimelineLinkManual = { start: first, end: last, base, controls: latest, points: controlledPath(base, latest) };
      setLinks((current) => current.map((item) => linkKey(item) === key ? { ...item, manual } : item));
    };
    const move = (moving: PointerEvent) => {
      if (moving.pointerId !== pointerId) return;
      const rect = track.getBoundingClientRect();
      const point = { x: moving.clientX - rect.left, y: moving.clientY - rect.top };
      if (Math.hypot(point.x - controls[controlIndex].point.x, point.y - controls[controlIndex].point.y) < 2 && !moved) return;
      moved = true;
      latest = controls.map((control, index) => index === controlIndex ? { ...control, point } : control);
      const manual: TimelineLinkManual = { start: first, end: last, base, controls: latest, points: controlledPath(base, latest) };
      setManualDraft({ key, manual });
      save();
    };
    const finish = (ending: PointerEvent) => { if (ending.pointerId !== pointerId) return; cleanup(); save(); setManualDraft(null); };
    const cancel = () => { cleanup(); save(); setManualDraft(null); };
    const cleanup = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", finish); window.removeEventListener("pointercancel", cancel); window.removeEventListener("blur", cancel); if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId); linkDragCleanupRef.current = null; };
    linkDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
  };

  const startEndpointDrag = (link: VisibleLink, endToMove: "from" | "to", event: ReactPointerEvent<SVGElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    linkDragCleanupRef.current?.();
    setSelectedLinkKey(linkKey(link));
    setSelectedLinkPosition(null);
    const track = trackRef.current;
    if (!track) return;
    const pointerId = event.pointerId;
    track.setPointerCapture(pointerId);
    setEndpointDragging(true);
    const first = link.points[0], last = link.points[link.points.length - 1];
    const key = linkKey(link);
    const origin = { x: event.clientX, y: event.clientY };
    const controlParts = link.manual?.base && link.controls.length ? restoreManualParts(link.manual, first, last) : null;
    const mainSegment = link.points.slice(0, -1).reduce((best, point, index) => {
      const next = link.points[index + 1], bestNext = link.points[best + 1], bestPoint = link.points[best];
      return Math.hypot(next.x - point.x, next.y - point.y) > Math.hypot(bestNext.x - bestPoint.x, bestNext.y - bestPoint.y) ? index : best;
    }, 0);
    const dragSegment = controlParts ? nearestSegment(controlParts.base, {
      x: (link.points[mainSegment].x + link.points[mainSegment + 1].x) / 2,
      y: (link.points[mainSegment].y + link.points[mainSegment + 1].y) / 2,
    }).index : mainSegment;
    const dragPoints = controlParts?.base ?? link.points;
    const horizontal = Math.abs(dragPoints[dragSegment].y - dragPoints[dragSegment + 1].y) < .2;
    let latest: TimelineLinkManual = { start: first, end: last, points: link.points };
    let moved = false;
    const update = (x: number, y: number) => {
      if (Math.hypot(x - origin.x, y - origin.y) < 3) return;
      moved = true;
      const rect = track.getBoundingClientRect();
      const cursor = { x: x - rect.left, y: y - rect.top };
      const { card, side } = hitCardAt(x, y);
      const id = Number(card?.dataset.todoId);
      const ownId = endToMove === "from" ? link.fromId : link.toId;
      const oppositeId = endToMove === "from" ? link.toId : link.fromId;
      if (card && Number.isSafeInteger(id) && id !== oppositeId && (id !== ownId || side)) {
        setManualDraft(null);
        setEndpointPreview(endToMove === "from" ? { start: cursor, end: last } : { start: first, end: cursor });
        return;
      }
      setEndpointPreview(null);
      const delta = horizontal ? cursor.y - dragPoints[dragSegment].y : cursor.x - dragPoints[dragSegment].x;
      const base = moveSegment(dragPoints, dragSegment, delta);
      latest = controlParts ? { start: first, end: last, base, controls: controlParts.controls, points: controlledPath(base, controlParts.controls) }
        : { start: first, end: last, points: base };
      setManualDraft({ key, manual: latest });
      setLinks((current) => current.map((item) => linkKey(item) === key ? { ...item, fromSide: link.fromSide, toSide: link.toSide, fromFixed: true, toFixed: true, route: undefined, manual: latest } : item));
    };
    const move = (moving: PointerEvent) => { if (moving.pointerId === pointerId) update(moving.clientX, moving.clientY); };
    const cancel = () => { cleanup(); setEndpointPreview(null); setManualDraft(null); };
    const finish = (ending: PointerEvent) => {
      if (ending.pointerId !== pointerId) return;
      update(ending.clientX, ending.clientY);
      cleanup();
      setEndpointPreview(null);
      setManualDraft(null);
      if (!moved) return;
      const { card, side } = hitCardAt(ending.clientX, ending.clientY);
      const id = Number(card?.dataset.todoId);
      const opposite = endToMove === "from" ? link.toId : link.fromId;
      const ownId = endToMove === "from" ? link.fromId : link.toId;
      if (!card || !Number.isSafeInteger(id) || id === opposite || (id === ownId && !side)) {
        setLinks((current) => current.map((item) => linkKey(item) === key ? { ...item, fromSide: link.fromSide, toSide: link.toSide, fromFixed: true, toFixed: true, route: undefined, manual: latest } : item));
        return;
      }
      if (id === ownId && side) {
        const trackRect = track.getBoundingClientRect(), cardRect = card.getBoundingClientRect();
        const newPort = portPoint({ id, left: cardRect.left - trackRect.left, top: cardRect.top - trackRect.top, right: cardRect.right - trackRect.left, bottom: cardRect.bottom - trackRect.top }, side);
        const start = endToMove === "from" ? newPort : first;
        const end = endToMove === "to" ? newPort : last;
        const fromSide = endToMove === "from" ? side : link.fromSide;
        const toSide = endToMove === "to" ? side : link.toSide;
        const lane = horizontal ? ending.clientY - trackRect.top : ending.clientX - trackRect.left;
        const points = routeThroughLane(start, end, fromSide, toSide, horizontal ? "horizontal" : "vertical", lane);
        setLinks((current) => current.map((item) => linkKey(item) === key ? { ...item, fromSide, toSide, fromFixed: true, toFixed: true, route: undefined, manual: { start, end, points } } : item));
        return;
      }
      const nextKey = endToMove === "from" ? `${id}:${opposite}` : `${opposite}:${id}`;
      if (links.some((other) => linkKey(other) === nextKey && linkKey(other) !== linkKey(link))) { showLinkNotice("这两个事项已经有一条同方向连线"); return; }
      setLinks((current) => current.map((item) => linkKey(item) !== linkKey(link) ? item : endToMove === "from"
        ? { ...item, fromId: id, fromSide: side, fromFixed: Boolean(side), manual: undefined, route: undefined }
        : { ...item, toId: id, toSide: side, toFixed: Boolean(side), manual: undefined, route: undefined }));
      setSelectedLinkKey(nextKey);
      setSelectedLinkPosition(null);
    };
    const cleanup = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", finish); window.removeEventListener("pointercancel", cancel); window.removeEventListener("blur", cancel); if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId); setEndpointDragging(false); linkDragCleanupRef.current = null; };
    linkDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
  };

  const jumpTo = (date: string, behavior: ScrollBehavior = "smooth") => {
    focusedDateRef.current = date;
    const viewport = viewportRef.current;
    const node = viewport?.querySelector<HTMLElement>('[data-date="' + date + '"]');
    if (viewport && node) viewport.scrollTo({ left: Math.max(0, nodeContentLeft(viewport, node) - 28), behavior });
  };

  const switchPeriod = (period: PeriodView) => {
    if (period === periodView) return;
    const date = captureVisibleDate();
    focusedDateRef.current = date;
    fullscreenAnchorRef.current = date;
    setHorizonCenter(date);
    const selected = new Date(date + "T12:00:00");
    const today = new Date(todayKey + "T12:00:00");
    setPeriodOffset(period === "month" ? (selected.getFullYear() - today.getFullYear()) * 12 + selected.getMonth() - today.getMonth()
      : period === "year" ? selected.getFullYear() - today.getFullYear() : 0);
    setPeriodView(period);
    setDetailDate(null);
    if (focusedTodoIdRef.current !== null) {
      setCollapsedDates((current) => { const next = new Set(current); next.delete(date); return next; });
      setExpandedCompactDates((current) => { const next = new Set(current); next.add(date); next.add(date.slice(0, 7) + "-01"); return next; });
    }
  };

  const movePeriod = (direction: -1 | 1) => {
    if (fullscreen || periodView === "week") viewportRef.current?.scrollBy({ left: direction * zoomLevels[zoom].width * 2, behavior: "smooth" });
    else {
      const current = new Date(captureVisibleDate() + "T12:00:00");
      const targetMonth = current.getMonth() + (periodView === "month" ? direction : 0);
      const targetYear = current.getFullYear() + (periodView === "year" ? direction : 0);
      const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
      const date = localDateKey(new Date(targetYear, targetMonth, Math.min(current.getDate(), lastDay), 12));
      const today = new Date(todayKey + "T12:00:00");
      focusedTodoIdRef.current = null;
      focusedDateRef.current = date;
      fullscreenAnchorRef.current = date;
      setHorizonCenter(date);
      setPeriodOffset(periodView === "month" ? (targetYear - today.getFullYear()) * 12 + targetMonth - today.getMonth() : targetYear - today.getFullYear());
    }
  };

  const returnToday = () => {
    focusedTodoIdRef.current = null;
    focusedDateRef.current = todayKey;
    fullscreenAnchorRef.current = todayKey;
    setPeriodOffset(0);
    setHorizonCenter(todayKey);
    setDateJump(todayKey);
    window.requestAnimationFrame(() => {
      const viewport = viewportRef.current;
      const key = !fullscreen && periodView === "year" ? todayKey.slice(0, 7) + "-01" : todayKey;
      const node = viewport?.querySelector<HTMLElement>(`[data-date="${key}"]`);
      if (viewport && node) viewport.scrollTo({ left: Math.max(0, nodeContentLeft(viewport, node) + node.offsetWidth / 2 - viewport.clientWidth / 2), behavior: "smooth" });
    });
  };

  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const viewport = viewportRef.current;
    const node = anchor && viewport?.querySelector<HTMLElement>('[data-date="' + anchor.date + '"]');
    if (viewport && node) {
      zoomAnchorRef.current = null;
      const started = performance.now();
      let frame = 0;
      const adjust = () => {
        viewport.scrollLeft = Math.max(0, nodeContentLeft(viewport, node) + node.offsetWidth * anchor.ratio + anchor.offset - anchor.x);
      };
      const followZoom = () => {
        adjust();
        if (performance.now() - started < 440) frame = window.requestAnimationFrame(followZoom);
      };
      adjust();
      frame = window.requestAnimationFrame(followZoom);
      return () => window.cancelAnimationFrame(frame);
    } else {
      zoomAnchorRef.current = null;
      jumpTo(focusedDateRef.current, "instant");
    }
  }, [todayKey, zoom]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const anchorDate = fullscreenAnchorRef.current;
    fullscreenAnchorRef.current = null;
    const date = anchorDate ?? focusedDateRef.current;
    const key = !fullscreen && periodView === "year" ? date.slice(0, 7) + "-01" : date;
    const started = performance.now();
    let frame = 0;
    const align = () => {
      const node = viewport.querySelector<HTMLElement>(`[data-date="${key}"]`);
      if (node) viewport.scrollLeft = Math.max(0, nodeContentLeft(viewport, node) + node.offsetWidth / 2 - viewport.clientWidth / 2);
      // Node widths animate when changing views; keep the same date centered throughout.
      if (performance.now() - started < 440) frame = window.requestAnimationFrame(align);
    };
    align();
    return () => window.cancelAnimationFrame(frame);
  }, [fullscreen, periodView, periodOffset, horizonCenter]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (fullscreen) { appliedTopSpacerRef.current = null; return; }
    const previous = appliedTopSpacerRef.current;
    appliedTopSpacerRef.current = topLinkSpacer;
    viewport.scrollTop = previous === null ? topLinkSpacer : viewport.scrollTop + topLinkSpacer - previous;
  }, [fullscreen, topLinkSpacer]);

  useLayoutEffect(() => {
    if (!fullscreen) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const frame = window.requestAnimationFrame(() => {
      const track = trackRef.current;
      const axisY = track ? Number.parseFloat(window.getComputedStyle(track).paddingTop) + 92 : viewport.clientHeight / 2;
      const desiredY = axisPlacement === "center" ? viewport.clientHeight / 2 : 126;
      viewport.scrollTop = Math.max(0, Math.min(viewport.scrollHeight - viewport.clientHeight, axisY - desiredY));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fullscreen, axisPlacement]);

  // The viewport stays a fixed size; its own scroll area follows cards to the last item.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track || fullscreen) return;
    const content = viewport.closest<HTMLElement>(".content");
    let frame = 0;
    let settleTimer = 0;
    const update = () => {
      const viewportRect = viewport.getBoundingClientRect();
      const pageFill = content
        ? Math.min(content.clientHeight - 20, content.getBoundingClientRect().bottom - viewportRect.top - 24)
        : window.innerHeight - viewportRect.top - 28;
      const height = Math.max(280, Math.ceil(pageFill));
      if (viewport.style.height !== `${height}px`) viewport.style.height = `${height}px`;
    };
    const schedule = () => { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    if (content) observer.observe(content);
    window.addEventListener("resize", schedule);
    schedule();
    settleTimer = window.setTimeout(schedule, 380);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      viewport.style.removeProperty("height");
    };
  }, [displayNodes, fullscreen, periodView, zoom, collapsedDates, expandedCompactDates, overviewOpen]);

  const toggleDate = (date: string) => {
    focusedTodoIdRef.current = null;
    focusedDateRef.current = date;
    setCollapsedDates((previous) => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const toggleFarDate = (date: string) => {
    focusedTodoIdRef.current = null;
    focusedDateRef.current = date;
    setExpandedFarDates((previous) => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const toggleCompactDate = (date: string) => {
    focusedTodoIdRef.current = null;
    focusedDateRef.current = date;
    setExpandedCompactDates((previous) => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const openDate = (date: string) => {
    setDetailDate(date);
    focusedTodoIdRef.current = null;
    focusedDateRef.current = date;
    setCollapsedDates((previous) => {
      if (!previous.has(date)) return previous;
      const updated = new Set(previous);
      updated.delete(date);
      return updated;
    });
    if (!fullscreen) window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const showLinkNotice = (message: string) => {
    setLinkNotice(message);
    if (linkNoticeTimerRef.current !== null) window.clearTimeout(linkNoticeTimerRef.current);
    linkNoticeTimerRef.current = window.setTimeout(() => setLinkNotice(""), 2800);
  };

  const startLink = (source: Todo, side: TimelineLinkSide, event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const track = trackRef.current;
    if (!track || !momentFor(source)) return;
    linkDragCleanupRef.current?.();
    const trackRect = track.getBoundingClientRect();
    const portRect = event.currentTarget.getBoundingClientRect();
    const start = { x: portRect.left + portRect.width / 2 - trackRect.left, y: portRect.top + portRect.height / 2 - trackRect.top };
    setDragLine({ fromId: source.id, side, start, end: start });
    const pointerId = event.pointerId;
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const bounds = track.getBoundingClientRect();
      setDragLine({ fromId: source.id, side, start, end: { x: moveEvent.clientX - bounds.left, y: moveEvent.clientY - bounds.top } });
    };
    const cancel = () => { cleanup(); setDragLine(null); setLinkModeId(null); };
    const finish = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      cleanup();
      setDragLine(null);
      setLinkModeId(null);
      const { card, side: toSide } = hitCardAt(upEvent.clientX, upEvent.clientY);
      if (!card) return;
      const target = todos.find((todo) => todo.id === Number(card.dataset.todoId));
      if (!target || target.id === source.id) return;
      setLinks((current) => current.some((link) => link.fromId === source.id && link.toId === target.id) ? current : [...current, { fromId: source.id, toId: target.id, fromSide: side, fromFixed: true, toSide, toFixed: Boolean(toSide) }]);
      showLinkNotice(`已串联：${source.title} → ${target.title}`);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      linkDragCleanupRef.current = null;
    };
    linkDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
  };

  const renderCard = (todo: Todo, connectable = false) => {
    const moment = momentFor(todo);
    const date = moment?.slice(0, 10);
    const overdue = Boolean(!todo.completed && moment && new Date(moment).getTime() < nowMs);
    const description = todo.description?.trim();
    const focusCard = () => { focusedTodoIdRef.current = todo.id; if (date) focusedDateRef.current = date; };
    const toggleCompact = () => {
      if (farOverview) {
        if (date) focusedDateRef.current = date;
        setCompactTodoIds((current) => current.filter((id) => id !== todo.id));
        setCollapsedDates((current) => { const next = new Set(current); if (date) next.delete(date); return next; });
        setZoom(normalMinimumZoom);
      } else setCompactTodoIds((current) => current.includes(todo.id) ? current.filter((id) => id !== todo.id) : [...current, todo.id]);
    };
    const compactCard = connectable && (farOverview || compactTodoIds.includes(todo.id));
    const selectCard = () => { focusCard(); setActiveTodoId(todo.id); setSelectedLinkKey(null); setSelectedLinkPosition(null); };
    const cardClick = (event: ReactMouseEvent<HTMLElement>) => { if (!(event.target as HTMLElement).closest("button")) selectCard(); };
    const cardDoubleClick = (event: ReactMouseEvent<HTMLElement>) => { if (!(event.target as HTMLElement).closest("button")) { selectCard(); setSelectedTodoId(todo.id); } };
    const cardKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter") { event.preventDefault(); selectCard(); setSelectedTodoId(todo.id); }
      else if (event.key === " ") { event.preventDefault(); selectCard(); }
    };
    const cardControls = connectable && <div className="timeline-card-controls">
      <button className="timeline-card-view-toggle" title={compactCard ? "放大为完整事项卡片" : "缩小为只显示名称的小卡片"} aria-label={compactCard ? `放大${todo.title}的卡片` : `缩小${todo.title}的卡片`} onClick={(event) => { event.stopPropagation(); toggleCompact(); }}><Icon name={compactCard ? "grow" : "shrink"} size={13} /></button>
      <button className="timeline-card-delete" title="删除事项" aria-label={`删除事项：${todo.title}`} onClick={(event) => { event.stopPropagation(); setPendingDeleteTodoId(todo.id); }}><Icon name="close" size={12} /></button>
    </div>;
    const ports = connectable && !farOverview && linkSides.map((side) => <button key={side} className={"timeline-link-port " + side} data-side={side} aria-label={`从${todo.title}的${{ top: "上方", right: "右侧", bottom: "下方", left: "左侧" }[side]}连接事项`} title="拖动到任意事项建立关联" onPointerDown={(event) => startLink(todo, side, event)} onClick={(event) => event.stopPropagation()} />);
    if (compactCard) return <article className={"time-branch-card is-compact panel " + (todo.completed ? "completed " : "") + (activeTodoId === todo.id ? "is-selected " : "") + (highlightedTodoId === todo.id ? "is-search-hit" : "")} key={todo.id} data-todo-id={todo.id} role="group" tabIndex={0} aria-label={"事项：" + todo.title + "；单击选中，双击查看详情"} onPointerEnter={focusCard} onFocusCapture={focusCard} onClick={cardClick} onDoubleClick={cardDoubleClick} onKeyDown={cardKeyDown}>
      {ports}<strong>{todo.title}</strong>{cardControls}
    </article>;
    return <article className={"time-branch-card panel " + (overdue ? "overdue " : "") + (todo.completed ? "completed " : "") + (linkModeId === todo.id ? "link-source " : "") + (activeTodoId === todo.id ? "is-selected " : "") + (highlightedTodoId === todo.id ? "is-search-hit" : "")} key={todo.id} data-todo-id={connectable ? todo.id : undefined} role="group" tabIndex={0} aria-label={"事项：" + todo.title + "；单击选中，双击查看详情"} onPointerEnter={focusCard} onFocusCapture={focusCard} onClick={cardClick} onDoubleClick={cardDoubleClick} onKeyDown={cardKeyDown}>
      {ports}
      {cardControls}
      <div className="time-branch-card-top">
        <time>{date ? shortDate(date) : "未定日期"}</time>
        <span className={"timeline-completion " + (todo.completed ? "done" : overdue ? "late" : "")}>{todo.completed ? "已完成" : overdue ? "已逾期" : "未完成"}</span>
        <time>{moment ? moment.slice(11, 16) : "待安排"}</time>
      </div>
      <strong>{todo.title}</strong>
      <span className={"timeline-status " + todo.status}>{todo.status === "waiting" ? "等待反馈" : "待我处理"}</span>
      {description && <p>{description}</p>}
      {todo.status === "waiting" && todo.waitingOn?.trim() && <small>等待 {todo.waitingOn.trim()} 回复</small>}
      <div className="time-branch-actions">
        {!connectable && <button onClick={() => setSelectedTodoId(todo.id)}>查看详情</button>}
        {connectable && <button className="timeline-connect-action" aria-pressed={linkModeId === todo.id} onClick={() => setLinkModeId((current) => current === todo.id ? null : todo.id)}>{linkModeId === todo.id ? "取消连线" : "连线"}</button>}
        {!todo.completed && (todo.status === "waiting"
          ? <button onClick={() => onReceivedFeedback(todo)}>收到反馈</button>
          : <button onClick={() => onEdit(todo, "waiting")}>转为等待</button>)}
        <button onClick={() => onEdit(todo)}>编辑</button>
        <button onClick={() => onComplete(todo)}>{todo.completed ? "恢复" : "完成"}</button>
      </div>
    </article>;
  };

  const detailItems = detailDate ? (fullscreen || periodView !== "year" ? timeline.days.find((day) => day.date === detailDate)?.items ?? [] : displayNodes.find((node) => node.date === detailDate)?.items ?? []) : [];
  const detailLabel = detailDate ? (!fullscreen && periodView === "year" ? `${Number(detailDate.slice(5, 7))}月 · 整月事项` : `${shortDate(detailDate)} · 当天全部事项`) : "";
  const selectedTodo = selectedTodoId === null ? null : todos.find((todo) => todo.id === selectedTodoId) ?? null;
  const pendingDeleteTodo = pendingDeleteTodoId === null ? null : todos.find((todo) => todo.id === pendingDeleteTodoId) ?? null;
  const relatedLinks = selectedTodo ? links.flatMap((link) => {
    const outgoing = link.fromId === selectedTodo.id;
    if (!outgoing && link.toId !== selectedTodo.id) return [];
    const other = todos.find((todo) => todo.id === (outgoing ? link.toId : link.fromId));
    return other ? [{ link, other, outgoing }] : [];
  }) : [];
  const linkCandidates = selectedTodo ? todos.filter((todo) => todo.id !== selectedTodo.id && momentFor(todo) && !links.some((link) => link.fromId === selectedTodo.id && link.toId === todo.id)).sort((a, b) => Date.parse(momentFor(a)) - Date.parse(momentFor(b))) : [];
  const selectedVisibleLink = visibleLinks.find((link) => linkKey(link) === selectedLinkKey);
  const linkToolsPosition = selectedVisibleLink ? (() => {
    const viewport = viewportRef.current;
    const middle = selectedVisibleLink.points[Math.floor(selectedVisibleLink.points.length / 2)];
    const anchor = selectedLinkPosition ?? middle;
    const scrollLeft = viewport?.scrollLeft ?? 0, scrollTop = viewport?.scrollTop ?? 0;
    const width = viewport?.clientWidth ?? window.innerWidth, height = viewport?.clientHeight ?? window.innerHeight;
    return {
      left: Math.max(scrollLeft + 8, Math.min(anchor.x + 12, scrollLeft + Math.max(8, width - 230))),
      top: Math.max(scrollTop + 8, Math.min(anchor.y + 12, scrollTop + Math.max(8, height - 72))),
    };
  })() : undefined;
  const activePeriod = fullscreen ? "week" : periodView;
  const nodeWidth = activePeriod === "week" ? level.width + "px" : activePeriod === "month" ? "64px" : "clamp(88px,calc((100vw - 300px) / 12),170px)";
  const periodCaption = activePeriod === "month" ? new Date(displayNodes[0].date + "T12:00:00").toLocaleDateString("zh-CN", { year: "numeric", month: "long" }) : activePeriod === "year" ? displayNodes[0].date.slice(0, 4) + "年" : "";
  const searchMatches = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase();
    if (!term) return [];
    return todos.filter((todo) => [todo.title, todo.description, todo.waitingOn ?? "", momentFor(todo), todo.status === "waiting" ? "等待反馈" : "待我处理"].some((part) => part.toLocaleLowerCase().includes(term)))
      .sort((a, b) => (momentFor(a) || "9999").localeCompare(momentFor(b) || "9999") || a.id - b.id);
  }, [todos, searchTerm]);
  const focusOnDate = (date: string) => {
    focusedTodoIdRef.current = null;
    focusedDateRef.current = date;
    setHorizonCenter(date);
    setDateJump(date);
    if (!fullscreen && periodView !== "week") setPeriodView("week");
    else window.requestAnimationFrame(() => jumpTo(date));
  };
  const focusSearchMatch = (index: number) => {
    if (!searchMatches.length) return;
    const nextIndex = (index + searchMatches.length) % searchMatches.length;
    const todo = searchMatches[nextIndex];
    focusedTodoIdRef.current = todo.id;
    setSearchIndex(nextIndex);
    setHighlightedTodoId(todo.id);
    const date = momentFor(todo).slice(0, 10);
    if (!date) {
      window.requestAnimationFrame(() => unscheduledRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      setSelectedTodoId(todo.id);
      return;
    }
    setCollapsedDates((previous) => {
      if (!previous.has(date)) return previous;
      const next = new Set(previous);
      next.delete(date);
      return next;
    });
    if (fullscreen && zoom < normalMinimumZoom) setZoom(defaultZoom);
    focusOnDate(date);
    focusedTodoIdRef.current = todo.id;
  };
  return <><div className={"horizontal-timeline zoom-" + Math.max(0, zoom - normalMinimumZoom) + (zoom < normalMinimumZoom ? " timeline-far-zoom" : "")} style={{ "--timeline-node-width": nodeWidth, "--timeline-card-scale": level.scale } as CSSProperties}>
    <div className="timeline-overview-launch-row"><button className="timeline-overview-toggle" title={overviewOpen ? "收起待办总览" : "打开待办总览"} aria-label={overviewOpen ? "收起待办总览" : "打开待办总览"} aria-expanded={overviewOpen} onClick={() => setOverviewOpen(!overviewOpen)}>总览</button></div>
    <div className={"timeline-dashboard-row" + (overviewOpen ? "" : " overview-hidden")}>
      <div className="horizontal-timeline-head">
        <h3>从现在，看到接下来</h3>
        <div className="timeline-controls">
          <div className="timeline-axis-setting" role="group" aria-label="全屏时轴线的默认位置"><button aria-pressed={axisPlacement === "top"} onClick={() => setAxisPlacement("top")}>顶部</button><button aria-pressed={axisPlacement === "center"} onClick={() => setAxisPlacement("center")}>居中</button></div>
          <div className="timeline-nav"><button className="timeline-search-toggle" title="搜索时间轴事项" aria-label="搜索时间轴事项" aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (!searchOpen) setOverviewOpen(false); }}><Icon name="search" size={15} /></button><div className="timeline-date-jump" title="选择日期"><ThemedDatePicker ariaLabel="选择日期并跳转" value={dateJump} onChange={(date) => { setHighlightedTodoId(null); setSearchOpen(false); focusOnDate(date); }} /></div><button title="向过去移动" onClick={() => movePeriod(-1)}><Icon name="back" size={15} /></button><button className="today-button" onClick={returnToday}>回到今天</button><button title="向未来移动" onClick={() => movePeriod(1)}><Icon name="chevron" size={15} /></button><button className="timeline-fullscreen-button" title={fullscreen ? "退出时间轴全屏" : "时间轴全屏展示"} aria-label={fullscreen ? "退出时间轴全屏" : "时间轴全屏展示"} onClick={() => void toggleFullscreen()}><Icon name={fullscreen ? "close" : "fullscreen"} size={16} /></button></div>
        </div>
      </div>
      {searchOpen && <section className="timeline-search-panel panel" aria-label="搜索时间轴事项"><header><strong>查找事项</strong><button aria-label="关闭搜索" onClick={() => setSearchOpen(false)}><Icon name="close" size={15} /></button></header><div className="timeline-search-input-row"><Icon name="search" size={16} /><input ref={searchInputRef} type="search" value={searchTerm} placeholder="搜索标题、描述、日期或等待对象" onChange={(event) => { setSearchTerm(event.target.value); setSearchIndex(0); setHighlightedTodoId(null); }} onKeyDown={(event) => { if (event.key === "Enter" && searchMatches.length) { event.preventDefault(); focusSearchMatch(event.shiftKey ? searchIndex - 1 : highlightedTodoId === searchMatches[searchIndex]?.id ? searchIndex + 1 : searchIndex); } }} /><span>{searchTerm.trim() ? `${searchMatches.length ? searchIndex + 1 : 0}/${searchMatches.length}` : ""}</span><button disabled={!searchMatches.length} aria-label="上一个结果" onClick={() => focusSearchMatch(searchIndex - 1)}><Icon name="back" size={14} /></button><button disabled={!searchMatches.length} aria-label="下一个结果" onClick={() => focusSearchMatch(searchIndex + 1)}><Icon name="chevron" size={14} /></button></div>{searchTerm.trim() && <div className="timeline-search-results">{searchMatches.length ? searchMatches.map((todo, index) => <button key={todo.id} className={index === searchIndex ? "active" : ""} onClick={() => focusSearchMatch(index)}><span><strong>{todo.title}</strong><small>{todo.description || (todo.status === "waiting" ? "等待反馈" : "待我处理")}</small></span><time>{momentFor(todo) ? `${shortDate(momentFor(todo).slice(0, 10))} ${momentFor(todo).slice(11, 16)}` : "未设日期"}</time></button>) : <p>没有找到相关事项</p>}</div>}</section>}
    </div>
      {overviewOpen ? <aside className="timeline-overview panel" aria-label="待办事项总览">
        <div className="timeline-overview-title"><div><span className="eyebrow">OVERVIEW</span><strong>待办总览</strong></div><div className="timeline-overview-title-actions"><span>{overview.total} 项</span><button onClick={() => setOverviewOpen(false)} title="收起待办总览" aria-label="收起待办总览"><Icon name="close" size={13} /></button></div></div>
        <div className="timeline-overview-range"><div className="timeline-overview-periods" role="group" aria-label="总览统计范围">{(["all", "week", "month", "year", "custom"] as const).map((period) => <button key={period} aria-pressed={overviewPeriod === period} onClick={() => setOverviewPeriod(period)}>{period === "all" ? "全部" : period === "week" ? "周" : period === "month" ? "月" : period === "year" ? "年" : "自定义"}</button>)}</div>{overviewPeriod === "custom" && <div className="timeline-overview-custom-dates"><label>起始<ThemedDatePicker ariaLabel="总览起始日期" value={overviewStart} onChange={(date) => { setOverviewStart(date); if (date > overviewEnd) setOverviewEnd(date); }} /></label><span>至</span><label>终止<ThemedDatePicker ariaLabel="总览终止日期" value={overviewEnd} onChange={(date) => { setOverviewEnd(date); if (date < overviewStart) setOverviewStart(date); }} /></label></div>}</div>
        <p className="timeline-overview-range-hint">{overviewPeriod === "all" ? "全部事项" : `${overview.start} 至 ${overview.end}`} · 按计划／跟进日期统计</p>
        <div className="timeline-overview-stats">
          <button onClick={() => overview.firstActionDate && focusOnDate(overview.firstActionDate)} disabled={!overview.firstActionDate}><strong>{overview.actionCount}</strong><span>待处理</span></button>
          <button onClick={() => overview.firstWaitingDate ? focusOnDate(overview.firstWaitingDate) : unscheduledRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })} disabled={!overview.waitingCount}><strong>{overview.waitingCount}</strong><span>等反馈</span></button>
          <button onClick={() => overview.firstOverdueDate && focusOnDate(overview.firstOverdueDate)} disabled={!overview.firstOverdueDate}><strong>{overview.overdueCount}</strong><span>已逾期</span></button>
          <button onClick={() => { const completed = todos.find((todo) => todo.completed && momentFor(todo)); if (completed) focusOnDate(momentFor(completed).slice(0, 10)); }} disabled={!overview.completedCount}><strong>{overview.completedCount}</strong><span>已完成</span></button>
        </div>
        {overview.undatedCount > 0 && <button className="timeline-undated-link" onClick={() => unscheduledRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })}>未设跟进时间 · {overview.undatedCount} 项{overviewPeriod !== "all" ? "（不计入此范围）" : ""} <span>查看 ↗</span></button>}
        <div className="timeline-overview-next"><span>优先关注</span>{overview.upcoming.length ? overview.upcoming.map((todo) => <button key={todo.id} onClick={() => focusOnDate(momentFor(todo).slice(0, 10))}><span>{todo.title}</span><time>{shortDate(momentFor(todo).slice(0, 10))}</time></button>) : <small>当前范围没有已安排的待办</small>}</div>
      </aside> : null}

    <div className="timeline-canvas-shell">
    {!fullscreen && periodCaption && <span className="timeline-period-caption">{periodCaption}</span>}
    {!fullscreen && <div className="timeline-period-switch" role="group" aria-label="时间范围">{(["week", "month", "year"] as const).map((period) => <button key={period} className={periodView === period ? "active" : ""} aria-pressed={periodView === period} onClick={() => switchPeriod(period)}>{period === "week" ? "周" : period === "month" ? "月" : "年"}</button>)}</div>}
    <div className={"timeline-scroll" + (dragging ? " is-panning" : "") + (dragLine || endpointDragging ? " is-connecting" : "") + (endpointDragging ? " is-reconnecting" : "") + (fullscreen ? " is-fullscreen axis-" + axisPlacement : " period-" + periodView)} ref={viewportRef} aria-label="横向事务时间轴" onPointerDownCapture={(event) => { if (!(event.target as HTMLElement).closest(".timeline-link-layer, .timeline-link-tools")) { setSelectedLinkKey(null); setSelectedLinkPosition(null); } }} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan} onLostPointerCapture={() => { dragRef.current = null; setDragging(false); }}>
      {fullscreen && <button className="timeline-canvas-exit" title="退出时间轴全屏（Esc）" aria-label="退出时间轴全屏" onClick={() => void toggleFullscreen()}><Icon name="close" size={18} /></button>}
      {fullscreen && detailDate && <section className="timeline-canvas-detail panel" aria-label={shortDate(detailDate) + "的全部事项"}><header><div><span className="eyebrow">DAY VIEW</span><strong>{shortDate(detailDate)} · 全部事项</strong></div><button onClick={() => setDetailDate(null)} aria-label="关闭当天事项"><Icon name="close" size={15} /></button></header><div>{detailItems.length ? detailItems.map((todo) => renderCard(todo)) : <p>这一天暂无事项。</p>}</div></section>}
      {linkNotice && <div className="timeline-link-notice" role="status">{linkNotice}</div>}
      <div className="timeline-track" ref={trackRef} style={{ "--timeline-top-spacer": `${topLinkSpacer}px` } as CSSProperties}>
        {!farOverview && (visibleLinks.length > 0 || dragLine || endpointPreview) && <svg className="timeline-link-layer" aria-label="事项关联线">
          <defs><marker id="timeline-link-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>
          {visibleLinks.map((link) => <g key={linkKey(link)}>
            <path className={"timeline-link-curve" + (link.style === "dashed" ? " is-dashed" : "") + (selectedLinkKey === linkKey(link) ? " is-selected" : "")} d={manualDraft?.key === linkKey(link) ? pathFor(manualDraft.manual.points) : link.path} strokeDasharray={link.style === "dashed" ? "8 10" : undefined} markerEnd="url(#timeline-link-arrow)" />
            <path className="timeline-link-hit" d={link.path} onPointerDown={(event) => selectOrDragLink(link, event)} onContextMenu={(event) => addLinkControl(link, event)} />
            {selectedLinkKey === linkKey(link) && <>
              {link.points.slice(1, -2).map((point, offset) => {
                const segment = offset + 1, next = link.points[segment + 1];
                const horizontal = Math.abs(point.y - next.y) < .2;
                if (Math.hypot(next.x - point.x, next.y - point.y) < 15) return null;
                return <line key={segment} className={"timeline-link-handle " + (horizontal ? "axis-y" : "axis-x")} x1={point.x} y1={point.y} x2={next.x} y2={next.y} onPointerDown={(event) => startSegmentDrag(link, segment, event)} onContextMenu={(event) => addLinkControl(link, event)} />;
              })}
              {link.controls.map((control, index) => <circle key={index} className="timeline-link-control" cx={control.point.x} cy={control.point.y} r="5" onPointerDown={(event) => startControlDrag(link, index, event)} />)}
              <circle className="timeline-link-endpoint-hit" cx={link.points[0].x} cy={link.points[0].y} r="18" onPointerDown={(event) => startEndpointDrag(link, "from", event)} />
              <circle className="timeline-link-endpoint" cx={link.points[0].x} cy={link.points[0].y} r="4" onPointerDown={(event) => startEndpointDrag(link, "from", event)} />
              <circle className="timeline-link-endpoint" cx={link.points[link.points.length - 1].x} cy={link.points[link.points.length - 1].y} r="4" onPointerDown={(event) => startEndpointDrag(link, "to", event)} />
            </>}
            <circle className="timeline-link-endpoint-hit timeline-link-arrow-hit" cx={link.points[link.points.length - 1].x} cy={link.points[link.points.length - 1].y} r="19" onPointerDown={(event) => startEndpointDrag(link, "to", event)} />
          </g>)}
          {dragLine && <path className="timeline-link-draft" d={previewPath(dragLine.start, dragLine.end, dragLine.side)} />}
          {endpointPreview && <path className="timeline-link-draft" d={previewPath(endpointPreview.start, endpointPreview.end)} />}
        </svg>}
        {!farOverview && selectedVisibleLink && <div className="timeline-link-tools" style={linkToolsPosition} onPointerDown={(event) => event.stopPropagation()}>
          {(["solid", "dashed"] as const).map((style) => <button key={style} type="button" aria-pressed={(selectedVisibleLink.style ?? "solid") === style} onClick={() => setLinks((current) => current.map((link) => linkKey(link) === selectedLinkKey ? { ...link, style } : link))}>{style === "solid" ? "实线" : "虚线"}</button>)}
          {selectedVisibleLink.manual && <button type="button" title="清除手工路径，重新自动排线" onClick={() => setLinks((current) => current.map((link) => linkKey(link) === selectedLinkKey ? { ...link, manual: undefined, route: undefined, fromFixed: false, toFixed: false } : link))}>自动排线</button>}
          <button type="button" title="仅删除这条连线（也可按 Delete）" aria-label="删除选中的连线" onClick={() => { setLinks((current) => current.filter((link) => linkKey(link) !== selectedLinkKey)); setSelectedLinkKey(null); setSelectedLinkPosition(null); }}>×</button>
        </div>}
        {displayNodes.map(({ date, items }, index) => {
          const day = new Date(date + "T12:00:00");
          const gap = activePeriod === "week" && index > 0 ? dayNumber(date) - dayNumber(displayNodes[index - 1].date) - 1 : 0;
          const comparison = activePeriod === "year" ? date.slice(0, 7).localeCompare(todayKey.slice(0, 7)) : date.localeCompare(todayKey);
          const position = comparison < 0 ? "past" : comparison === 0 ? "today" : "future";
          const collapsed = collapsedDates.has(date);
          const expanded = farOverview ? items.length > 0 && expandedFarDates.has(date) : activePeriod === "week" ? !collapsed : expandedCompactDates.has(date);
          return <div className="timeline-track-segment" key={date}>
            {gap > 0 && <div className="timeline-date-gap"><span>略过 {gap} 天</span></div>}
            <section className={"timeline-date-node " + position + (items.length ? " has-items" : "") + (farOverview && expanded ? " is-far-expanded" : "") + (expanded && activePeriod !== "week" ? " is-expanded" : "") + (day.getDate() === 1 ? " month-start" : "")} data-date={date}>
              <button className="timeline-date-toggle" title="左键展开或收起；右键打开新建事项菜单" onClick={() => farOverview ? toggleFarDate(date) : activePeriod === "week" ? toggleDate(date) : toggleCompactDate(date)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); focusedDateRef.current = date; setDateContextMenu({ date, x: Math.min(event.clientX, window.innerWidth - 146), y: Math.min(event.clientY, window.innerHeight - 52) }); }} aria-expanded={expanded} aria-label={`${activePeriod === "year" ? `${day.getFullYear()}年${day.getMonth() + 1}月` : shortDate(date)}，${items.length}项，${expanded ? "收起事项" : "展开事项"}`}>
                <small>{activePeriod === "year" ? day.getFullYear() + "年" : activePeriod === "month" ? day.toLocaleDateString("zh-CN", { weekday: "short" }) : day.getFullYear() + " · " + day.toLocaleDateString("zh-CN", { weekday: "long" })}</small><strong>{activePeriod === "year" ? `${day.getMonth() + 1}月` : activePeriod === "month" ? `${day.getDate()}日` : shortDate(date)}</strong>{(items.length > 0 || position === "today") && <span>{items.length} 项</span>}<i className="timeline-node-dot" />
              </button>
              <div className={"timeline-node-branches" + (!items.length ? " empty" : "") + (!expanded ? " is-collapsed" : "") + (expanded && activePeriod !== "week" ? " is-expanded" : "")}>
                {farOverview ? expanded && items.map((todo) => renderCard(todo, true))
                  : activePeriod !== "week" && !expanded ? items.length > 0 && <button className="timeline-period-count" onClick={() => toggleCompactDate(date)}>{items.length} 项 <span>↗</span></button>
                  : level.preview === 0 && activePeriod === "week" ? items.length > 0 && <button className="timeline-period-count" onClick={() => openDate(date)}>{items.length} 项</button>
                    : !expanded ? items.length > 0 && <span className="timeline-collapsed-hint">{items.length} 项已收起</span>
                      : items.length
                        ? <>{items.map((todo) => renderCard(todo, true))}<button className="timeline-more-link" onClick={() => openDate(date)}>{activePeriod === "year" ? `查看本月全部（${items.length} 项）` : `查看当天全部（${items.length} 项）`}</button></>
                        : position === "today" && <div className="timeline-empty-day"><span>今天还没有待处理事项</span><button onClick={() => onEdit(null)}>添加一件事 <Icon name="plus" size={13} /></button></div>}
              </div>
            </section>
          </div>;
        })}
      </div>
    </div>
    </div>

    {detailDate && !fullscreen && <section className="timeline-detail panel" ref={detailRef}><header><div><span className="eyebrow">DAY VIEW</span><h3>{detailLabel}</h3><p>这里集中查看所选时间的事项。</p></div><button onClick={() => setDetailDate(null)} aria-label="关闭当天全部事项">×</button></header><div className="timeline-detail-grid">{detailItems.length ? detailItems.map((todo) => renderCard(todo)) : <p>这一天暂无事项。</p>}</div></section>}
    {timeline.unscheduled.length > 0 && <section className="timeline-unscheduled panel" ref={unscheduledRef}><header><span className="eyebrow">NEEDS A DATE</span><h3>还没有下次跟进时间</h3><p>为这些事设置跟进时间，避免等待中的事项被遗漏。</p></header><div>{timeline.unscheduled.map((todo) => renderCard(todo))}</div></section>}
  </div>
  {dateContextMenu && createPortal(<div className="timeline-date-context-menu" role="menu" style={{ left: Math.max(8, dateContextMenu.x), top: Math.max(8, dateContextMenu.y) }}><button role="menuitem" onClick={() => { const date = dateContextMenu.date; setDateContextMenu(null); focusedDateRef.current = date; onEdit(null, "action", date); }}>新建事项</button></div>, document.body)}
  {pendingDeleteTodo && createPortal(<div className="timeline-delete-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingDeleteTodoId(null); }}>
    <section className="timeline-delete-dialog panel" role="alertdialog" aria-modal="true" aria-labelledby="timeline-delete-title" aria-describedby="timeline-delete-description">
      <h3 id="timeline-delete-title">是否确认删除？</h3>
      <p id="timeline-delete-description">将删除“{pendingDeleteTodo.title}”及其连线。删除后仍可按 Ctrl+Z 撤回。</p>
      <div><button ref={deleteCancelRef} onClick={() => setPendingDeleteTodoId(null)}>取消</button><button className="timeline-delete-confirm" onClick={() => { setPendingDeleteTodoId(null); setActiveTodoId(null); setSelectedTodoId(null); onDelete(pendingDeleteTodo); }}>确认删除</button></div>
    </section>
  </div>, document.body)}
  {selectedTodo && createPortal(<div className="timeline-item-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedTodoId(null); }}>
    <section className="timeline-item-dialog panel" role="dialog" aria-modal="true" aria-label={selectedTodo.title}>
      <header><div><span className="eyebrow">TASK FOCUS</span><span>一件事，单独看清楚</span></div><button ref={modalCloseRef} title="关闭事项详情" aria-label="关闭事项详情" onClick={() => setSelectedTodoId(null)}><Icon name="close" size={20} /></button></header>
      <div className="timeline-item-content">
        <div className="timeline-item-state"><span className={"timeline-status " + selectedTodo.status}>{selectedTodo.status === "waiting" ? "等待反馈" : "待我处理"}</span><span className={"timeline-completion " + (selectedTodo.completed ? "done" : momentFor(selectedTodo) && new Date(momentFor(selectedTodo)).getTime() < nowMs ? "late" : "")}>{selectedTodo.completed ? "已完成" : momentFor(selectedTodo) && new Date(momentFor(selectedTodo)).getTime() < nowMs ? "已逾期" : "未完成"}</span></div>
        <h2>{selectedTodo.title}</h2>
        <div className="timeline-item-facts"><div><small>{selectedTodo.status === "waiting" ? "下次跟进" : "计划时间"}</small><strong>{momentFor(selectedTodo) ? new Date(momentFor(selectedTodo)).toLocaleString("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long", hour: "2-digit", minute: "2-digit" }) : "暂未安排"}</strong></div><div><small>优先级</small><strong>{selectedTodo.priority === "high" ? "高" : selectedTodo.priority === "medium" ? "中" : "低"}</strong></div>{selectedTodo.status === "waiting" && selectedTodo.waitingOn?.trim() && <div><small>等待对象</small><strong>{selectedTodo.waitingOn}</strong></div>}</div>
        {selectedTodo.description?.trim() && <section className="timeline-item-description"><span className="eyebrow">NOTE</span><p>{selectedTodo.description.trim()}</p></section>}
        {(linkCandidates.length > 0 || relatedLinks.length > 0) && <section className="timeline-item-related"><span className="eyebrow">串联事项</span>{linkCandidates.length > 0 && <div className="timeline-link-create"><select aria-label="选择关联事项" value={pendingLinkTarget ?? ""} onChange={(event) => setPendingLinkTarget(event.target.value ? Number(event.target.value) : null)}><option value="">连接到任意已安排事项…</option>{linkCandidates.map((todo) => <option key={todo.id} value={todo.id}>{shortDate(momentFor(todo).slice(0, 10))} {momentFor(todo).slice(11, 16)} · {todo.title}</option>)}</select><button disabled={pendingLinkTarget === null} onClick={() => { if (pendingLinkTarget === null) return; setLinks((current) => current.some((link) => link.fromId === selectedTodo.id && link.toId === pendingLinkTarget) ? current : [...current, { fromId: selectedTodo.id, toId: pendingLinkTarget }]); setPendingLinkTarget(null); }}>连接</button></div>}<div>{relatedLinks.map(({ link, other, outgoing }) => <div key={`${link.fromId}:${link.toId}`}><button onClick={() => setSelectedTodoId(other.id)}><span>{outgoing ? "指向 →" : "← 指向此项"}</span><strong>{other.title}</strong><small>{momentFor(other) ? new Date(momentFor(other)).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "未定时间"}</small></button><button className="timeline-unlink" aria-label={`断开与${other.title}的连接`} title="断开连接" onClick={() => setLinks((current) => current.filter((item) => item.fromId !== link.fromId || item.toId !== link.toId))}><Icon name="close" size={14} /></button></div>)}</div></section>}
      </div>
      <footer><button onClick={() => { setSelectedTodoId(null); onEdit(selectedTodo); }}>编辑事项</button>{!selectedTodo.completed && selectedTodo.status === "waiting" && <button onClick={() => { setSelectedTodoId(null); onReceivedFeedback(selectedTodo); }}>收到反馈</button>}<button className="timeline-item-delete" title="删除事项（也可按 Delete，Ctrl+Z 撤回）" onClick={() => { setSelectedTodoId(null); onDelete(selectedTodo); }}>× 删除事项</button><button className="timeline-item-primary" onClick={() => { setSelectedTodoId(null); onComplete(selectedTodo); }}>{selectedTodo.completed ? "恢复待办" : "标记完成"}</button></footer>
    </section>
  </div>, document.body)}
  </>;
}
