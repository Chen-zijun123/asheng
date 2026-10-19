import { Dispatch, PointerEvent as ReactPointerEvent, SetStateAction, WheelEvent as ReactWheelEvent, useEffect, useMemo, useRef, useState } from "react";
import { AppConfirmDialog, AppFormDialog } from "../components/AppDialog";
import { Icon } from "../Icon";
import type { FlowEdge, FlowNode, Workflow } from "../models";
import { nowLabel, uid } from "../models";

const WORLD_WIDTH = 1400;
const WORLD_HEIGHT = 900;
type Viewport = { x: number; y: number; scale: number };

function buildDemoPath(workflow: Workflow) {
  const start = workflow.nodes.find((node) => node.type === "开始") ?? workflow.nodes[0];
  if (!start) return [];
  const path = [start.id];
  const visited = new Set([start.id]);
  let current = start;
  while (current.type !== "结束" && path.length <= workflow.nodes.length + 2) {
    const outgoing = workflow.edges.filter((edge) => edge.source === current.id);
    const edge = outgoing.find((candidate) => candidate.isDefault) ?? outgoing[0];
    if (!edge || visited.has(edge.target)) break;
    const next = workflow.nodes.find((node) => node.id === edge.target);
    if (!next) break;
    path.push(next.id);
    visited.add(next.id);
    current = next;
  }
  return path;
}

function edgePath(from: FlowNode, to: FlowNode) {
  const x1 = from.x + 9.5;
  const y1 = from.y;
  const x2 = to.x;
  const y2 = to.y;
  const bend = Math.max(5, Math.abs(x2 - x1) * .44);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
}

export function WorkflowsView({ workflows, setWorkflows, selectedId, setSelectedId }: {
  workflows: Workflow[];
  setWorkflows: Dispatch<SetStateAction<Workflow[]>>;
  selectedId: string;
  setSelectedId: (id: string) => void;
}) {
  const workflow = workflows.find((item) => item.id === selectedId) ?? workflows[0];
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [speed, setSpeed] = useState(1500);
  const [editingNode, setEditingNode] = useState<FlowNode | null>(null);
  const [deletingNode, setDeletingNode] = useState<FlowNode | null>(null);
  const [deletingWorkflow, setDeletingWorkflow] = useState<Workflow | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ x: 45, y: 60, scale: .72 });
  const [panning, setPanning] = useState(false);
  const [canvasFullscreen, setCanvasFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null);
  const panRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const demoPath = useMemo(() => workflow ? buildDemoPath(workflow) : [], [workflow]);

  useEffect(() => {
    if (!presenting || !autoPlaying || currentStep >= demoPath.length - 1) {
      if (currentStep >= demoPath.length - 1) setAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setCurrentStep((step) => Math.min(demoPath.length - 1, step + 1)), speed);
    return () => window.clearTimeout(timer);
  }, [presenting, autoPlaying, currentStep, demoPath.length, speed]);

  const fitCanvas = () => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.min(1, Math.max(.48, Math.min((rect.width - 70) / WORLD_WIDTH, (rect.height - 70) / WORLD_HEIGHT)));
    setViewport({ scale, x: (rect.width - WORLD_WIDTH * scale) / 2, y: (rect.height - WORLD_HEIGHT * scale) / 2 });
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(fitCanvas);
    return () => window.cancelAnimationFrame(frame);
  }, [workflow?.id, canvasFullscreen]);

  useEffect(() => {
    if (!canvasFullscreen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setCanvasFullscreen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [canvasFullscreen]);

  if (!workflow) return <div className="empty-panel panel"><strong>还没有工作流</strong><button className="primary-button" onClick={() => { const next = createWorkflow(1); setWorkflows([next]); setSelectedId(next.id); }}>创建工作流</button></div>;

  const update = (updater: (workflow: Workflow) => Workflow) => setWorkflows((all) => all.map((item) => item.id === workflow.id ? { ...updater(item), updatedAt: nowLabel() } : item));
  const addNode = (type: FlowNode["type"]) => update((item) => ({ ...item, nodes: [...item.nodes, { id: uid("node"), type, title: "新的" + type, note: "双击编辑内容", x: 42, y: 68 }] }));
  const saveNode = (values: Record<string, string>) => {
    if (!editingNode) return;
    const title = values.title.trim();
    if (!title) return;
    update((item) => ({ ...item, nodes: item.nodes.map((candidate) => candidate.id === editingNode.id ? { ...candidate, title, note: values.note.trim() } : candidate) }));
    setEditingNode(null);
  };
  const removeNode = (id: string) => {
    const node = workflow.nodes.find((candidate) => candidate.id === id);
    if (node) setDeletingNode(node);
  };
  const confirmRemoveNode = () => {
    if (!deletingNode) return;
    const id = deletingNode.id;
    update((item) => ({ ...item, nodes: item.nodes.filter((candidate) => candidate.id !== id), edges: item.edges.filter((edge) => edge.source !== id && edge.target !== id) }));
    setSelectedNode(null);
    setConnectFrom(null);
    setDeletingNode(null);
  };
  const connectTo = (target: string) => {
    if (!connectFrom || connectFrom === target || workflow.edges.some((edge) => edge.source === connectFrom && edge.target === target)) { setConnectFrom(null); return; }
    const outgoing = workflow.edges.filter((edge) => edge.source === connectFrom);
    const edge: FlowEdge = { id: uid("edge"), source: connectFrom, target, isDefault: outgoing.length === 0 };
    update((item) => ({ ...item, edges: [...item.edges, edge] }));
    setConnectFrom(null);
  };
  const moveNode = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (presenting || dragRef.current?.id !== id) return;
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    const worldX = (event.clientX - stage.left - viewport.x) / viewport.scale;
    const worldY = (event.clientY - stage.top - viewport.y) / viewport.scale;
    const x = Math.max(1, Math.min(88, worldX / WORLD_WIDTH * 100));
    const y = Math.max(5, Math.min(94, worldY / WORLD_HEIGHT * 100));
    update((item) => ({ ...item, nodes: item.nodes.map((node) => node.id === id ? { ...node, x, y } : node) }));
  };
  const startPresentation = (auto: boolean) => { setPresenting(true); setAutoPlaying(auto); setCurrentStep(0); setSelectedNode(null); fitCanvas(); };
  const create = () => { const next = createWorkflow(workflows.length + 1); setWorkflows((all) => [...all, next]); setSelectedId(next.id); setSelectedNode(null); };
  const duplicate = (item: Workflow) => { const next = structuredClone(item); next.id = uid("workflow"); next.title += " 副本"; next.nodes = next.nodes.map((node) => ({ ...node, id: uid("node") })); const mapping = new Map(item.nodes.map((node, index) => [node.id, next.nodes[index].id])); next.edges = item.edges.map((edge) => ({ ...edge, id: uid("edge"), source: mapping.get(edge.source) ?? edge.source, target: mapping.get(edge.target) ?? edge.target })); next.updatedAt = nowLabel(); setWorkflows((all) => [...all, next]); setSelectedId(next.id); };
  const confirmRemoveWorkflow = () => { if (!deletingWorkflow) return; const remaining = workflows.filter((candidate) => candidate.id !== deletingWorkflow.id); setWorkflows(remaining); if (workflow.id === deletingWorkflow.id && remaining[0]) setSelectedId(remaining[0].id); setDeletingWorkflow(null); };
  const zoomTo = (nextScale: number, anchorX?: number, anchorY?: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    const scale = Math.max(.4, Math.min(1.7, nextScale));
    if (!rect) { setViewport((current) => ({ ...current, scale })); return; }
    const px = anchorX ?? rect.width / 2;
    const py = anchorY ?? rect.height / 2;
    setViewport((current) => ({ scale, x: px - (px - current.x) / current.scale * scale, y: py - (py - current.y) / current.scale * scale }));
  };
  const wheelCanvas = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    zoomTo(viewport.scale * (event.deltaY > 0 ? .9 : 1.1), event.clientX - rect.left, event.clientY - rect.top);
  };
  const beginPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button,.edge-inspector,.presentation-controls,.workflow-zoom,.workflow-node-library,.workflow-canvas-tools")) return;
    panRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: viewport.x, originY: viewport.y };
    setPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const panCanvas = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const x = pan.originX + event.clientX - pan.startX;
    const y = pan.originY + event.clientY - pan.startY;
    setViewport((current) => ({ ...current, x, y }));
  };
  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panRef.current?.pointerId === event.pointerId) {
      panRef.current = null;
      setPanning(false);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const activeNodeId = demoPath[currentStep];
  const selected = workflow.nodes.find((node) => node.id === selectedNode);
  const outgoing = selected ? workflow.edges.filter((edge) => edge.source === selected.id) : [];

  return <div className="asset-manager workflow-manager">
    <aside className="asset-sidebar panel"><div className="asset-sidebar-head"><div><span className="eyebrow">WORKFLOWS</span><h3>我的工作流</h3></div><button className="icon-button" onClick={create}><Icon name="plus" /></button></div><div className="asset-list">{workflows.map((item) => <div className={`asset-item ${item.id === workflow.id ? "active" : ""}`} key={item.id}><button className="asset-select" onClick={() => { setSelectedId(item.id); setSelectedNode(null); setPresenting(false); }}><span className="workflow-thumb"><Icon name="flow" /></span><span><strong>{item.title}</strong><small>{item.nodes.length} 个节点 · {new Date(item.updatedAt).toLocaleDateString("zh-CN")}</small></span></button><div><button title="复制" onClick={() => duplicate(item)}><Icon name="copy" size={14} /></button><button title="删除" onClick={() => setDeletingWorkflow(item)}><Icon name="trash" size={14} /></button></div></div>)}</div></aside>
    <section className={`workflow-page panel ${presenting ? "presenting" : ""} ${canvasFullscreen ? "canvas-mode" : ""}`}>
      <div className="canvas-top"><div><span className="eyebrow">VISUAL AUTOMATION</span><input value={workflow.title} onChange={(event) => update((item) => ({ ...item, title: event.target.value }))} /></div><div><span className="saved-badge">{workflow.nodes.length} 个节点</span>{!presenting && <><button className="secondary-button small" onClick={() => startPresentation(false)}><Icon name="play" size={14} />手动演示</button><button className="primary-button small" onClick={() => startPresentation(true)}><Icon name="spark" size={14} />一键演示</button></>}{presenting && <button className="secondary-button small" onClick={() => { setPresenting(false); setAutoPlaying(false); }}><Icon name="back" size={14} />退出演示</button>}<button className="icon-button" title="只全屏画布" onClick={() => setCanvasFullscreen(true)}><Icon name="fullscreen" size={17} /></button></div></div>
      <div ref={stageRef} className={`flow-stage ${panning ? "panning" : ""} ${canvasFullscreen ? "canvas-fullscreen" : ""}`} onWheel={wheelCanvas} onPointerDown={beginPan} onPointerMove={panCanvas} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={(event) => { if (panRef.current?.pointerId === event.pointerId) { panRef.current = null; setPanning(false); } }}>
        {!presenting && <aside className="workflow-node-library"><header><span>NODE LIBRARY</span><strong>节点库</strong></header>{(["开始", "步骤", "判断", "备注", "结束"] as FlowNode["type"][]).map((type) => <button key={type} className={`library-${type}`} onClick={() => addNode(type)}><i>＋</i><span>{type}<small>{type === "开始" ? "触发入口" : type === "判断" ? "条件分支" : type === "结束" ? "流程出口" : type === "备注" ? "补充说明" : "执行动作"}</small></span></button>)}</aside>}
        {!presenting && selected && <div className="workflow-canvas-tools"><span><i />{selected.title}</span><button className={connectFrom ? "active" : ""} onClick={() => setConnectFrom(connectFrom ? null : selected.id)}><Icon name="connect" size={14} />{connectFrom ? "取消连接" : "连接"}</button><button onClick={() => setEditingNode(selected)}><Icon name="edit" size={14} />编辑</button><button className="danger" onClick={() => removeNode(selected.id)}><Icon name="trash" size={14} />删除</button></div>}
        {canvasFullscreen && <div className="workflow-fullscreen-head"><div><span>CANVAS MODE</span><strong>{workflow.title}</strong></div><button title="退出画布全屏" onClick={() => setCanvasFullscreen(false)}><Icon name="close" size={17} /></button></div>}
        <div className="flow-world" style={{ width: WORLD_WIDTH, height: WORLD_HEIGHT, transform: `translate(${viewport.x}px,${viewport.y}px) scale(${viewport.scale})` }}>
          <svg className="flow-lines" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>{workflow.edges.map((edge) => { const from = workflow.nodes.find((node) => node.id === edge.source); const to = workflow.nodes.find((node) => node.id === edge.target); return from && to ? <path key={edge.id} className={edge.isDefault ? "default" : ""} d={edgePath(from, to)} markerEnd="url(#flow-arrow)" /> : null; })}</svg>
          {workflow.nodes.map((node) => <button key={node.id} className={`flow-node type-${node.type} ${selectedNode === node.id ? "selected " : ""}${connectFrom === node.id ? "connecting " : ""}${presenting && activeNodeId === node.id ? "active " : ""}${presenting && activeNodeId !== node.id ? "dim" : ""}`} style={{ left: `${node.x}%`, top: `${node.y}%` }} onClick={(event) => { event.stopPropagation(); presenting ? setCurrentStep(Math.max(0, demoPath.indexOf(node.id))) : connectFrom ? connectTo(node.id) : setSelectedNode(node.id); }} onDoubleClick={(event) => { event.stopPropagation(); if (!presenting) setEditingNode(node); }} onPointerDown={(event) => { event.stopPropagation(); if (!presenting && !connectFrom) { dragRef.current = { id: node.id, pointerId: event.pointerId }; event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerMove={(event) => moveNode(event, node.id)} onPointerUp={(event) => { dragRef.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}><i className="flow-port input" /><span>{node.type}</span><strong>{node.title}</strong><small>{node.note}</small><i className="flow-port output" /></button>)}
        </div>
        {!presenting && selected && outgoing.length > 0 && <div className="edge-inspector"><strong>“{selected.title}”的出口</strong>{outgoing.map((edge) => { const target = workflow.nodes.find((node) => node.id === edge.target); return <div key={edge.id}><button className={edge.isDefault ? "active" : ""} onClick={() => update((item) => ({ ...item, edges: item.edges.map((candidate) => candidate.source === selected.id ? { ...candidate, isDefault: candidate.id === edge.id } : candidate) }))}>{edge.isDefault ? "默认路线" : "设为默认"}</button><span>→ {target?.title ?? "未知节点"}</span><button title="删除连线" onClick={() => update((item) => ({ ...item, edges: item.edges.filter((candidate) => candidate.id !== edge.id) }))}><Icon name="trash" size={13} /></button></div>; })}</div>}
        <div className="workflow-zoom"><button title="缩小" onClick={() => zoomTo(viewport.scale - .1)}>−</button><button title="适应画布" onClick={fitCanvas}>{Math.round(viewport.scale * 100)}%</button><button title="放大" onClick={() => zoomTo(viewport.scale + .1)}>＋</button></div>
        <div className="workflow-pan-hint">拖动空白处平移 · 滚轮缩放整张画布</div>
        {presenting && <div className="presentation-controls"><button disabled={currentStep === 0} onClick={() => setCurrentStep((step) => Math.max(0, step - 1))}><Icon name="prev" /></button><button className="auto-toggle" onClick={() => setAutoPlaying(!autoPlaying)}><Icon name={autoPlaying ? "pause" : "play"} size={16} />{autoPlaying ? "暂停" : "继续"}</button><span><strong>{Math.min(currentStep + 1, demoPath.length)}</strong> / {demoPath.length}</span><select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="2400">慢速</option><option value="1500">正常</option><option value="800">快速</option></select><button disabled={currentStep >= demoPath.length - 1} onClick={() => setCurrentStep((step) => Math.min(demoPath.length - 1, step + 1))}><Icon name="next" /></button></div>}
      </div>
    </section>
    {editingNode && <AppFormDialog title="修改工作流节点" description={`正在编辑「${editingNode.type}」节点，内容会直接显示在画布中。`} confirmLabel="保存节点" fields={[{ name: "title", label: "节点标题", value: editingNode.title, required: true }, { name: "note", label: "节点说明", type: "textarea", value: editingNode.note, placeholder: "补充这个节点要做什么" }]} onSubmit={saveNode} onClose={() => setEditingNode(null)} />}
    {deletingNode && <AppConfirmDialog title={`删除“${deletingNode.title}”？`} description="与它相连的路线也会一起移除，这个操作无法撤销。" confirmLabel="删除节点" onConfirm={confirmRemoveNode} onClose={() => setDeletingNode(null)} />}
    {deletingWorkflow && <AppConfirmDialog title={`删除工作流“${deletingWorkflow.title}”？`} description="整个工作流及其中的节点都会被移除。" confirmLabel="删除工作流" onConfirm={confirmRemoveWorkflow} onClose={() => setDeletingWorkflow(null)} />}
  </div>;
}

function createWorkflow(index: number): Workflow {
  const start = uid("node");
  const end = uid("node");
  return { id: uid("workflow"), title: "新工作流 " + index, nodes: [{ id: start, type: "开始", title: "开始", note: "从这里出发", x: 18, y: 45 }, { id: end, type: "结束", title: "结束", note: "在这里完成", x: 70, y: 45 }], edges: [{ id: uid("edge"), source: start, target: end, isDefault: true }], updatedAt: nowLabel() };
}
