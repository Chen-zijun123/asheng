import { Dispatch, ReactNode, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import type { Note } from "../models";
import { downloadText } from "../utils";
import { AppConfirmDialog, AppFormDialog } from "../components/AppDialog";
import { setAppFullscreen } from "../desktop";

export function NotesView({ notes, setNotes, selectedId, setSelectedId }: { notes: Note[]; setNotes: Dispatch<SetStateAction<Note[]>>; selectedId: number; setSelectedId: (id: number) => void }) {
  const [graphOpen, setGraphOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<{ mode: "new" | "rename"; folder?: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ mode: "folder"; folder: string } | { mode: "note" } | null>(null);
  const [linkDialog, setLinkDialog] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selected = notes.find((note) => note.id === selectedId) ?? notes[0];
  const folders = [...new Set(notes.map((note) => note.folder))];
  const linkedTitles = selected ? [...selected.content.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) => match[1]) : [];
  const backlinks = selected ? notes.filter((note) => note.id !== selected.id && note.content.includes("[[" + selected.title + "]]")) : [];
  const suggestions = wikiQuery === null ? [] : notes.filter((note) => note.id !== selected?.id && note.title.toLowerCase().includes(wikiQuery.toLowerCase())).slice(0, 6);

  const addNote = (folder = folders[0] ?? "未分类") => {
    const note: Note = { id: Date.now(), title: "无标题笔记", folder, content: "", updated: "刚刚" };
    setNotes((current) => [...current, note]);
    setSelectedId(note.id);
    setPreview(false);
  };
  const saveFolder = (values: Record<string, string>) => {
    const name = values.name.trim();
    if (!name || !folderDialog) return;
    if (folderDialog.mode === "new") addNote(name);
    else if (folderDialog.folder && name !== folderDialog.folder) setNotes((current) => current.map((note) => note.folder === folderDialog.folder ? { ...note, folder: name } : note));
    setFolderDialog(null);
  };
  const removeFolder = (folder: string) => setConfirmDialog({ mode: "folder", folder });
  const deleteNote = () => {
    if (selected) setConfirmDialog({ mode: "note" });
  };
  const confirmDelete = () => {
    if (!confirmDialog) return;
    if (confirmDialog.mode === "folder") setNotes((current) => current.map((note) => note.folder === confirmDialog.folder ? { ...note, folder: "未分类" } : note));
    else if (selected) {
    const remaining = notes.filter((note) => note.id !== selected.id);
    setNotes(remaining);
    if (remaining[0]) setSelectedId(remaining[0].id);
    }
    setConfirmDialog(null);
  };
  const renameNote = (title: string) => {
    if (!selected) return;
    const previous = selected.title;
    setNotes((current) => current.map((note) => ({ ...note, title: note.id === selected.id ? title : note.title, content: note.id === selected.id ? note.content : note.content.split("[[" + previous + "]]").join("[[" + title + "]]"), updated: note.id === selected.id ? "刚刚" : note.updated })));
  };
  const updateContent = (content: string) => selected && setNotes((current) => current.map((note) => note.id === selected.id ? { ...note, content, updated: "刚刚" } : note));
  const openLinkedNote = (title: string) => {
    const target = notes.find((note) => note.title === title);
    if (target) { setSelectedId(target.id); setPreview(true); }
  };
  const insertAround = (before: string, after = before) => {
    const area = textareaRef.current;
    if (!area || !selected) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    updateContent(selected.content.slice(0, start) + before + selected.content.slice(start, end) + after + selected.content.slice(end));
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(start + before.length, end + before.length); });
  };
  const insertWiki = (title: string) => {
    const area = textareaRef.current;
    if (!area || !selected) return;
    const cursor = area.selectionStart;
    const before = selected.content.slice(0, cursor);
    const match = before.match(/\[\[([^\]\n]*)$/);
    if (!match) return insertAround("[[" + title, "]] ");
    const start = cursor - match[0].length;
    const next = selected.content.slice(0, start) + "[[" + title + "]]" + selected.content.slice(cursor);
    updateContent(next);
    setWikiQuery(null);
    requestAnimationFrame(() => { const position = start + title.length + 4; area.focus(); area.setSelectionRange(position, position); });
  };

  if (!selected) return <div className="empty-panel panel"><Icon name="note" size={30} /><strong>还没有笔记</strong><button className="primary-button" onClick={() => addNote()}>创建第一篇笔记</button></div>;

  return <div className="notes-layout">
    <aside className="note-tree panel">
      <div className="tree-top"><div className="search-box"><Icon name="search" size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索笔记" /></div><button className="icon-button" title="新建文件夹" onClick={() => setFolderDialog({ mode: "new" })}><Icon name="folder" size={16} /></button><button className="icon-button" title="新建笔记" onClick={() => addNote()}><Icon name="plus" /></button></div>
      <div className="tree-scroll">{folders.map((folder) => <div className="folder-group" key={folder}>
        <div className="folder-title"><button onClick={() => setCollapsed((current) => current.includes(folder) ? current.filter((item) => item !== folder) : [...current, folder])}><Icon name="chevron" size={14} /></button><Icon name="folder" size={16} /><span>{folder}</span><button title="重命名文件夹" onClick={() => setFolderDialog({ mode: "rename", folder })}><Icon name="edit" size={13} /></button><button title="删除文件夹" onClick={() => removeFolder(folder)}><Icon name="trash" size={13} /></button></div>
        {!collapsed.includes(folder) && notes.filter((note) => note.folder === folder && (note.title + note.content).toLowerCase().includes(query.toLowerCase())).map((note) => <button key={note.id} className={"note-row " + (selected.id === note.id ? "active" : "")} onClick={() => setSelectedId(note.id)}><Icon name="note" size={15} /><span>{note.title}</span></button>)}
      </div>)}</div>
      <button className="graph-button" onClick={() => setGraphOpen(true)}><Icon name="graph" size={17} />打开关系图<span>{notes.length} 个节点</span></button>
    </aside>
    <section className="note-editor panel">
      <div className="note-breadcrumb"><span>笔记</span><Icon name="chevron" size={13} /><select value={selected.folder} onChange={(event) => setNotes((current) => current.map((note) => note.id === selected.id ? { ...note, folder: event.target.value, updated: "刚刚" } : note))}>{folders.map((folder) => <option key={folder}>{folder}</option>)}</select></div>
      <div className="note-title-line"><input value={selected.title} onChange={(event) => renameNote(event.target.value)} /><div><span>{selected.updated}</span><button className="text-button" onClick={() => downloadText(selected.title.replace(/[\\/:*?"<>|]/g, "-") + ".md", selected.content, "text/markdown;charset=utf-8")}>导出 MD</button><button className="icon-button danger" title="删除笔记" onClick={deleteNote}><Icon name="trash" size={16} /></button></div></div>
      <div className="editor-toolbar rich"><button className={!preview ? "active" : ""} onClick={() => setPreview(false)}>编辑</button><button className={preview ? "active" : ""} onClick={() => setPreview(true)}>阅读</button><span /><button onMouseDown={(event) => event.preventDefault()} onClick={() => insertAround("**")}><b>B</b></button><button onMouseDown={(event) => event.preventDefault()} onClick={() => insertAround("*")}><i>I</i></button><button onMouseDown={(event) => event.preventDefault()} onClick={() => insertAround("~~")}><s>S</s></button><span /><button onMouseDown={(event) => event.preventDefault()} onClick={() => insertAround("- ", "")}>• 列表</button><button onMouseDown={(event) => event.preventDefault()} onClick={() => setLinkDialog(true)}><Icon name="link" size={15} /></button><button onMouseDown={(event) => event.preventDefault()} onClick={() => insertAround("`")}>代码</button></div>
      <div className="note-writing-wrap">{preview ? <NotePreview content={selected.content} onOpenLink={openLinkedNote} /> : <textarea ref={textareaRef} className="note-writing-area" value={selected.content} onChange={(event) => { const content = event.target.value; updateContent(content); const before = content.slice(0, event.target.selectionStart); const match = before.match(/\[\[([^\]\n]*)$/); setWikiQuery(match ? match[1] : null); }} onKeyUp={(event) => { const before = event.currentTarget.value.slice(0, event.currentTarget.selectionStart); const match = before.match(/\[\[([^\]\n]*)$/); setWikiQuery(match ? match[1] : null); }} spellCheck={false} />}
        {!preview && wikiQuery !== null && suggestions.length > 0 && <div className="wiki-suggestions">{suggestions.map((note) => <button key={note.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insertWiki(note.title)}><Icon name="link" size={13} />{note.title}<small>{note.folder}</small></button>)}</div>}
      </div>
      <div className="note-relations"><div><span className="eyebrow">LINKED NOTES</span><div className="relation-chips">{linkedTitles.map((title) => <button key={title} onClick={() => openLinkedNote(title)}><Icon name="link" size={13} />{title}</button>)}{!linkedTitles.length && <small>输入 [[ 后选择笔记建立连接</small>}</div></div><div><span className="eyebrow">BACKLINKS</span><div className="relation-chips">{backlinks.map((note) => <button key={note.id} onClick={() => setSelectedId(note.id)}>{note.title}</button>)}{!backlinks.length && <small>暂无反向链接</small>}</div></div></div>
    </section>
    {graphOpen && <GraphOverlay notes={notes} selectedId={selected.id} onSelect={(id) => { setSelectedId(id); setGraphOpen(false); }} onClose={() => setGraphOpen(false)} />}
    {folderDialog && <AppFormDialog title={folderDialog.mode === "new" ? "新建笔记文件夹" : "重命名文件夹"} confirmLabel={folderDialog.mode === "new" ? "创建并写笔记" : "保存名称"} fields={[{ name: "name", label: "文件夹名称", value: folderDialog.folder ?? "", placeholder: "例如：项目、阅读、灵感", required: true }]} onSubmit={saveFolder} onClose={() => setFolderDialog(null)} />}
    {confirmDialog && <AppConfirmDialog title={confirmDialog.mode === "note" ? `删除笔记“${selected.title}”？` : `移除文件夹“${confirmDialog.folder}”？`} description={confirmDialog.mode === "folder" ? "文件夹中的笔记不会删除，会统一移动到“未分类”。" : "这篇笔记以及它的内容会被删除。"} confirmLabel={confirmDialog.mode === "folder" ? "移除文件夹" : "删除笔记"} onConfirm={confirmDelete} onClose={() => setConfirmDialog(null)} />}
    {linkDialog && <AppFormDialog title="链接另一篇笔记" description="选中的笔记会以双向链接语法插入到当前光标位置。" confirmLabel="插入链接" fields={[{ name: "title", label: "目标笔记", type: "select", value: notes.find((note) => note.id !== selected.id)?.title ?? "", options: notes.filter((note) => note.id !== selected.id).map((note) => ({ value: note.title, label: `${note.title} · ${note.folder}` })) }]} onSubmit={(values) => { if (values.title) insertAround("[[" + values.title, "]] "); setLinkDialog(false); }} onClose={() => setLinkDialog(false)} />}
  </div>;
}

function renderInline(text: string, onOpenLink: (title: string) => void): ReactNode[] {
  return text.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    const link = part.match(/^\[\[([^\]]+)\]\]$/);
    if (link) return <button key={index} className="inline-wikilink" onClick={() => onOpenLink(link[1])}><Icon name="link" size={13} />{link[1]}</button>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <s key={index}>{part.slice(2, -2)}</s>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return <span key={index}>{part}</span>;
  });
}

function NotePreview({ content, onOpenLink }: { content: string; onOpenLink: (title: string) => void }) {
  const lines = content.split(/\r?\n/);
  return <div className="note-preview">{lines.map((line, index) => {
    if (!line.trim()) return <br key={index} />;
    if (line.startsWith("### ")) return <h3 key={index}>{renderInline(line.slice(4), onOpenLink)}</h3>;
    if (line.startsWith("## ")) return <h2 key={index}>{renderInline(line.slice(3), onOpenLink)}</h2>;
    if (line.startsWith("# ")) return <h1 key={index}>{renderInline(line.slice(2), onOpenLink)}</h1>;
    if (/^[-*] /.test(line)) return <div className="preview-list" key={index}>• {renderInline(line.slice(2), onOpenLink)}</div>;
    if (/^\d+\. /.test(line)) return <div className="preview-list" key={index}>{renderInline(line, onOpenLink)}</div>;
    if (line.startsWith("> ")) return <blockquote key={index}>{renderInline(line.slice(2), onOpenLink)}</blockquote>;
    return <p key={index}>{renderInline(line, onOpenLink)}</p>;
  })}</div>;
}

function GraphOverlay({ notes, selectedId, onSelect, onClose }: { notes: Note[]; selectedId: number; onSelect: (id: number) => void; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const [nodePositions, setNodePositions] = useState<Record<number, { x: number; y: number }>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const nodeDragRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const suppressNodeClickRef = useRef<number | null>(null);
  const edges = useMemo(() => notes.flatMap((note, source) => [...note.content.matchAll(/\[\[([^\]]+)\]\]/g)].flatMap((match) => { const target = notes.findIndex((candidate) => candidate.title === match[1]); return target < 0 ? [] : [{ source, target, key: note.id + "-" + notes[target].id }]; })), [notes]);
  const positions = useMemo(() => {
    const count = notes.length;
    if (!count) return [];
    const points = notes.map((note, index) => {
      const angle = index * 2.399963 + (note.id % 17) * .03;
      const radius = .15 + .56 * Math.sqrt((index + 1) / count);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
    for (let iteration = 0; iteration < 220; iteration += 1) {
      const forces = points.map(() => ({ x: 0, y: 0 }));
      for (let a = 0; a < count; a += 1) for (let b = a + 1; b < count; b += 1) {
        const dx = points[a].x - points[b].x;
        const dy = points[a].y - points[b].y;
        const distance2 = Math.max(.0025, dx * dx + dy * dy);
        const force = .0018 / distance2;
        forces[a].x += dx * force; forces[a].y += dy * force;
        forces[b].x -= dx * force; forces[b].y -= dy * force;
      }
      edges.forEach((edge) => {
        const dx = points[edge.target].x - points[edge.source].x;
        const dy = points[edge.target].y - points[edge.source].y;
        const distance = Math.max(.01, Math.hypot(dx, dy));
        const pull = (distance - .24) * .014;
        forces[edge.source].x += dx / distance * pull; forces[edge.source].y += dy / distance * pull;
        forces[edge.target].x -= dx / distance * pull; forces[edge.target].y -= dy / distance * pull;
      });
      const cooling = .07 * (1 - iteration / 260);
      points.forEach((point, index) => {
        forces[index].x -= point.x * .0018; forces[index].y -= point.y * .0018;
        point.x = Math.max(-.92, Math.min(.92, point.x + Math.max(-cooling, Math.min(cooling, forces[index].x))));
        point.y = Math.max(-.86, Math.min(.86, point.y + Math.max(-cooling, Math.min(cooling, forces[index].y))));
      });
    }
    return points.map((point) => ({ x: 50 + point.x * 42, y: 50 + point.y * 42 }));
  }, [notes, edges]);
  const visiblePositions = positions.map((position, index) => nodePositions[notes[index].id] ?? position);
  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window) return;
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFullscreen = async () => {
    const next = !fullscreen;
    try { await setAppFullscreen(next); } catch (error) { console.warn("关系图无法切换系统全屏，已保留应用内全屏", error); }
    setFullscreen(next);
  };
  const leaveFullscreen = async () => {
    if (!fullscreen) return;
    try { await setAppFullscreen(false); } catch (error) { console.warn("关系图退出系统全屏失败", error); }
    setFullscreen(false);
  };
  const closeGraph = async () => { await leaveFullscreen(); onClose(); };
  const selectNote = async (id: number) => { await leaveFullscreen(); onSelect(id); };
  const finishNodeDrag = (id: number) => {
    if (nodeDragRef.current?.moved) suppressNodeClickRef.current = id;
    nodeDragRef.current = null;
  };

  const overlay = <div className={`overlay graph-overlay ${fullscreen ? "is-system-fullscreen" : ""}`}>
    <div className="graph-top"><div><span className="eyebrow">LOCAL GRAPH / {notes.length} NOTES</span><h2>关系图谱</h2><p>连接自然聚合成知识星群；背景与节点光色会跟随当前界面风格</p></div><div><button className="icon-button" title="缩小图谱" onClick={() => setScale((value) => Math.max(.65, value - .15))}>−</button><span>{Math.round(scale * 100)}%</span><button className="icon-button" title="放大图谱" onClick={() => setScale((value) => Math.min(2, value + .15))}>＋</button><button className={`icon-button graph-fullscreen-button ${fullscreen ? "active" : ""}`} title={fullscreen ? "退出全屏" : "全屏查看关系图"} onClick={() => void toggleFullscreen()}><Icon name={fullscreen ? "close" : "fullscreen"} size={16} /></button><button className="primary-button small" onClick={() => void closeGraph()}>返回笔记</button></div></div>
    <div ref={stageRef} className="graph-stage" onWheel={(event) => { event.preventDefault(); setScale((value) => Math.max(.65, Math.min(2, value + (event.deltaY < 0 ? .1 : -.1)))); }} onPointerDown={(event) => { if ((event.target as HTMLElement).closest("button")) return; dragRef.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (!dragRef.current) return; setOffset({ x: dragRef.current.ox + event.clientX - dragRef.current.x, y: dragRef.current.oy + event.clientY - dragRef.current.y }); }} onPointerUp={(event) => { dragRef.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { dragRef.current = null; }}>
      <div className="cosmos-field" aria-hidden="true"><i className="nebula nebula-one" /><i className="nebula nebula-two" /><i className="nebula nebula-three" /><span className="atmosphere-veil" /></div>
      <div className="graph-plane" style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}><svg viewBox="0 0 100 100" preserveAspectRatio="none">{edges.map((edge) => <line key={edge.key} x1={visiblePositions[edge.source].x} y1={visiblePositions[edge.source].y} x2={visiblePositions[edge.target].x} y2={visiblePositions[edge.target].y} />)}</svg>{notes.map((note, index) => <button key={note.id} className={"graph-node " + (note.id === selectedId ? "active" : "")} style={{ left: visiblePositions[index].x + "%", top: visiblePositions[index].y + "%" }} onPointerDown={(event) => { event.stopPropagation(); const current = visiblePositions[index]; nodeDragRef.current = { id: note.id, startX: event.clientX, startY: event.clientY, originX: current.x, originY: current.y, moved: false }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { const drag = nodeDragRef.current; const rect = stageRef.current?.getBoundingClientRect(); if (!drag || drag.id !== note.id || !rect) return; const dx = event.clientX - drag.startX; const dy = event.clientY - drag.startY; if (Math.hypot(dx, dy) > 3) drag.moved = true; setNodePositions((current) => ({ ...current, [note.id]: { x: Math.max(2, Math.min(98, drag.originX + dx / rect.width * 100 / scale)), y: Math.max(3, Math.min(97, drag.originY + dy / rect.height * 100 / scale)) } })); }} onPointerUp={(event) => { event.stopPropagation(); finishNodeDrag(note.id); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => finishNodeDrag(note.id)} onClick={() => { if (suppressNodeClickRef.current === note.id) { suppressNodeClickRef.current = null; return; } void selectNote(note.id); }}><span /><strong>{note.title}</strong><small>{note.folder}</small></button>)}</div>
      <div className="graph-legend"><span><i className="core" />当前笔记</span><span><i />其他笔记</span><span>滚轮缩放 · 拖动节点或图谱 · 悬停感应 · 点击打开</span></div>
    </div>
  </div>;
  return fullscreen ? createPortal(overlay, document.body) : overlay;
}
