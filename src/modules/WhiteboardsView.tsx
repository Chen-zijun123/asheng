import { Dispatch, PointerEvent as ReactPointerEvent, SetStateAction, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { BoardElement, BoardTool, Whiteboard } from "../models";
import { nowLabel, uid } from "../models";
import { AppConfirmDialog, AppFormDialog } from "../components/AppDialog";

const tools: BoardTool[] = ["选择", "画笔", "文字", "箭头", "矩形", "圆形", "橡皮"];
const canvasWidth = 1200;
const canvasHeight = 720;

function elementBounds(element: BoardElement) {
  if (element.type === "path" && element.points?.length) {
    const xs = element.points.map((point) => point.x);
    const ys = element.points.map((point) => point.y);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }
  return { x: Math.min(element.x, element.x + (element.width ?? 0)), y: Math.min(element.y, element.y + (element.height ?? 0)), width: Math.abs(element.width ?? 0), height: Math.abs(element.height ?? 0) };
}

function drawArrow(context: CanvasRenderingContext2D, element: BoardElement) {
  const x2 = element.x + (element.width ?? 0);
  const y2 = element.y + (element.height ?? 0);
  const angle = Math.atan2(y2 - element.y, x2 - element.x);
  context.moveTo(element.x, element.y);
  context.lineTo(x2, y2);
  context.moveTo(x2, y2);
  context.lineTo(x2 - 16 * Math.cos(angle - Math.PI / 6), y2 - 16 * Math.sin(angle - Math.PI / 6));
  context.moveTo(x2, y2);
  context.lineTo(x2 - 16 * Math.cos(angle + Math.PI / 6), y2 - 16 * Math.sin(angle + Math.PI / 6));
}

function drawElements(context: CanvasRenderingContext2D, elements: BoardElement[], selectedId?: string | null) {
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  elements.forEach((element) => {
    context.save();
    context.strokeStyle = element.color;
    context.fillStyle = element.color;
    context.lineWidth = element.strokeWidth;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    if (element.type === "path" && element.points?.length) {
      context.moveTo(element.points[0].x, element.points[0].y);
      element.points.slice(1).forEach((point) => context.lineTo(point.x, point.y));
    } else if (element.type === "rect") context.rect(element.x, element.y, element.width ?? 0, element.height ?? 0);
    else if (element.type === "ellipse") context.ellipse(element.x + (element.width ?? 0) / 2, element.y + (element.height ?? 0) / 2, Math.abs(element.width ?? 0) / 2, Math.abs(element.height ?? 0) / 2, 0, 0, Math.PI * 2);
    else if (element.type === "arrow") drawArrow(context, element);
    else if (element.type === "text") { context.font = "500 24px 'Segoe UI', sans-serif"; context.fillText(element.text ?? "", element.x, element.y); }
    if (element.type !== "text") context.stroke();
    if (element.id === selectedId) {
      const bounds = elementBounds(element);
      context.strokeStyle = "#8f7cff";
      context.lineWidth = 1.5;
      context.setLineDash([7, 6]);
      context.strokeRect(bounds.x - 8, bounds.y - 8, Math.max(bounds.width, 20) + 16, Math.max(bounds.height, 20) + 16);
    }
    context.restore();
  });
}

function hitElement(elements: BoardElement[], x: number, y: number) {
  return [...elements].reverse().find((element) => {
    const bounds = elementBounds(element);
    return x >= bounds.x - 14 && x <= bounds.x + Math.max(bounds.width, 20) + 14 && y >= bounds.y - 14 && y <= bounds.y + Math.max(bounds.height, 20) + 14;
  });
}

function moveElement(element: BoardElement, dx: number, dy: number): BoardElement {
  return { ...element, x: element.x + dx, y: element.y + dy, points: element.points?.map((point) => ({ x: point.x + dx, y: point.y + dy })) };
}

export function WhiteboardsView({ boards, setBoards, selectedId, setSelectedId }: { boards: Whiteboard[]; setBoards: Dispatch<SetStateAction<Whiteboard[]>>; selectedId: string; setSelectedId: (id: string) => void }) {
  const current = boards.find((board) => board.id === selectedId) ?? boards[0];
  const [tool, setTool] = useState<BoardTool>("选择");
  const [zoom, setZoom] = useState(1);
  const [selectedElement, setSelectedElement] = useState<string | null>(null);
  const [draft, setDraft] = useState<BoardElement | null>(null);
  const [textPoint, setTextPoint] = useState<{ x: number; y: number } | null>(null);
  const [deletingBoard, setDeletingBoard] = useState<Whiteboard | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<{ mode: "draw" | "move"; startX: number; startY: number; original?: BoardElement } | null>(null);
  const undoRef = useRef<Record<string, BoardElement[][]>>({});
  const redoRef = useRef<Record<string, BoardElement[][]>>({});

  const elements = current?.elements ?? [];
  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (context) drawElements(context, draft ? [...elements, draft] : elements, selectedElement);
  }, [elements, draft, selectedElement, current?.id]);

  if (!current) return <div className="empty-panel panel"><strong>还没有白板</strong><button className="primary-button" onClick={() => { const board = { id: uid("board"), title: "新白板", elements: [], updatedAt: nowLabel() }; setBoards([board]); setSelectedId(board.id); }}>创建白板</button></div>;

  const updateBoard = (updater: (board: Whiteboard) => Whiteboard) => setBoards((all) => all.map((board) => board.id === current.id ? { ...updater(board), updatedAt: nowLabel() } : board));
  const pushHistory = () => {
    undoRef.current[current.id] = [...(undoRef.current[current.id] ?? []), structuredClone(current.elements)].slice(-40);
    redoRef.current[current.id] = [];
  };
  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / bounds.width * canvasWidth, y: (event.clientY - bounds.top) / bounds.height * canvasHeight };
  };
  const pointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const cursor = point(event);
    const hit = hitElement(elements, cursor.x, cursor.y);
    if (tool === "选择") {
      setSelectedElement(hit?.id ?? null);
      if (hit) { pushHistory(); gestureRef.current = { mode: "move", startX: cursor.x, startY: cursor.y, original: structuredClone(hit) }; event.currentTarget.setPointerCapture(event.pointerId); }
      return;
    }
    if (tool === "橡皮") {
      if (hit) { pushHistory(); updateBoard((board) => ({ ...board, elements: board.elements.filter((element) => element.id !== hit.id) })); setSelectedElement(null); }
      return;
    }
    if (tool === "文字") {
      setTextPoint(cursor);
      return;
    }
    pushHistory();
    const type = tool === "画笔" ? "path" : tool === "箭头" ? "arrow" : tool === "矩形" ? "rect" : "ellipse";
    const next: BoardElement = { id: uid("element"), type, x: cursor.x, y: cursor.y, width: 0, height: 0, color: "#a99cff", strokeWidth: 3, points: type === "path" ? [cursor] : undefined };
    setDraft(next);
    gestureRef.current = { mode: "draw", startX: cursor.x, startY: cursor.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const cursor = point(event);
    if (gesture.mode === "move" && gesture.original) {
      const moved = moveElement(gesture.original, cursor.x - gesture.startX, cursor.y - gesture.startY);
      updateBoard((board) => ({ ...board, elements: board.elements.map((element) => element.id === moved.id ? moved : element) }));
      return;
    }
    setDraft((currentDraft) => !currentDraft ? null : currentDraft.type === "path" ? { ...currentDraft, points: [...(currentDraft.points ?? []), cursor] } : { ...currentDraft, width: cursor.x - gesture.startX, height: cursor.y - gesture.startY });
  };
  const pointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (gestureRef.current?.mode === "draw" && draft) updateBoard((board) => ({ ...board, elements: [...board.elements, draft] }));
    gestureRef.current = null;
    setDraft(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const undo = () => {
    const history = undoRef.current[current.id] ?? [];
    const previous = history.pop();
    if (!previous) return;
    redoRef.current[current.id] = [...(redoRef.current[current.id] ?? []), structuredClone(current.elements)];
    updateBoard((board) => ({ ...board, elements: previous }));
  };
  const redo = () => {
    const future = redoRef.current[current.id] ?? [];
    const next = future.pop();
    if (!next) return;
    undoRef.current[current.id] = [...(undoRef.current[current.id] ?? []), structuredClone(current.elements)];
    updateBoard((board) => ({ ...board, elements: next }));
  };
  const createBoard = () => { const board: Whiteboard = { id: uid("board"), title: "新白板 " + (boards.length + 1), elements: [], updatedAt: nowLabel() }; setBoards((all) => [...all, board]); setSelectedId(board.id); };
  const duplicate = (board: Whiteboard) => { const copy: Whiteboard = { ...structuredClone(board), id: uid("board"), title: board.title + " 副本", updatedAt: nowLabel() }; setBoards((all) => [...all, copy]); setSelectedId(copy.id); };
  const remove = (board: Whiteboard) => setDeletingBoard(board);
  const confirmRemove = () => { if (!deletingBoard) return; const remaining = boards.filter((item) => item.id !== deletingBoard.id); setBoards(remaining); if (deletingBoard.id === current.id && remaining[0]) setSelectedId(remaining[0].id); setDeletingBoard(null); };
  const exportPng = () => { const anchor = document.createElement("a"); anchor.href = canvasRef.current?.toDataURL("image/png") ?? ""; anchor.download = current.title.replace(/[\\/:*?"<>|]/g, "-") + ".png"; anchor.click(); };

  return <div className="asset-manager whiteboard-manager">
    <aside className="asset-sidebar panel"><div className="asset-sidebar-head"><div><span className="eyebrow">WHITEBOARDS</span><h3>我的白板</h3></div><button className="icon-button" onClick={createBoard}><Icon name="plus" /></button></div><div className="asset-list">{boards.map((board) => <div className={"asset-item " + (board.id === current.id ? "active" : "")} key={board.id}><button className="asset-select" onClick={() => { setSelectedId(board.id); setSelectedElement(null); }}><BoardThumbnail board={board} /><span><strong>{board.title}</strong><small>{board.elements.length} 个元素 · {new Date(board.updatedAt).toLocaleDateString("zh-CN")}</small></span></button><div><button title="复制" onClick={() => duplicate(board)}><Icon name="copy" size={14} /></button><button title="删除" onClick={() => remove(board)}><Icon name="trash" size={14} /></button></div></div>)}</div></aside>
    <section className="canvas-page panel"><div className="canvas-top"><div><span className="eyebrow">OBJECT CANVAS</span><input value={current.title} onChange={(event) => updateBoard((board) => ({ ...board, title: event.target.value }))} /></div><div><span className="saved-badge">自动保存</span><button className="text-button" onClick={exportPng}>导出 PNG</button></div></div>
      <div className="floating-tools">{tools.map((item) => <button key={item} className={tool === item ? "active" : ""} onClick={() => setTool(item)} title={item}>{item === "选择" ? "↖" : item === "画笔" ? <Icon name="pen" /> : item === "文字" ? "T" : item === "箭头" ? "↗" : item === "矩形" ? "□" : item === "圆形" ? "○" : "⌫"}</button>)}<span /><button title="撤销" onClick={undo}>↶</button><button title="重做" onClick={redo}>↷</button>{selectedElement && <button title="删除选中元素" onClick={() => { pushHistory(); updateBoard((board) => ({ ...board, elements: board.elements.filter((element) => element.id !== selectedElement) })); setSelectedElement(null); }}><Icon name="trash" size={15} /></button>}</div>
      <div className="whiteboard-stage"><div className="canvas-scroll"><canvas ref={canvasRef} width={canvasWidth} height={canvasHeight} style={{ transform: `scale(${zoom})` }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} /></div><div className="zoom-control"><button onClick={() => setZoom((value) => Math.max(.55, value - .1))}>−</button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom((value) => Math.min(1.7, value + .1))}>＋</button></div></div>
    </section>
    {textPoint && <AppFormDialog title="添加白板文字" description="文字会落在你刚才点击的位置，之后可以用选择工具移动。" confirmLabel="放到白板" fields={[{ name: "text", label: "文字内容", placeholder: "写下一句话", required: true }]} onSubmit={(values) => { const text = values.text.trim(); if (text) { pushHistory(); updateBoard((board) => ({ ...board, elements: [...board.elements, { id: uid("element"), type: "text", x: textPoint.x, y: textPoint.y, text, color: "#a99cff", strokeWidth: 3 }] })); } setTextPoint(null); }} onClose={() => setTextPoint(null)} />}
    {deletingBoard && <AppConfirmDialog title={`删除白板“${deletingBoard.title}”？`} description="白板中的图形、文字和笔迹都会一起删除。" confirmLabel="删除白板" onConfirm={confirmRemove} onClose={() => setDeletingBoard(null)} />}
  </div>;
}

function BoardThumbnail({ board }: { board: Whiteboard }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const context = ref.current?.getContext("2d"); if (!context) return; context.save(); context.scale(120 / canvasWidth, 72 / canvasHeight); drawElements(context, board.elements); context.restore(); }, [board]);
  return <canvas className="board-thumbnail" ref={ref} width="120" height="72" />;
}
