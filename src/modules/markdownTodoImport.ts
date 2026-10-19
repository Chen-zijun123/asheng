import type { Todo } from "../models";

export type MarkdownTodoCandidate = Omit<Todo, "id"> & {
  importSourceKey: string;
  sourceFile: string;
  sourceLine: number;
};

export type MarkdownTodoIssue = { sourceFile: string; sourceLine: number; reason: string };

export type MarkdownTodoParseResult = {
  items: MarkdownTodoCandidate[];
  issues: MarkdownTodoIssue[];
  checkboxCount: number;
};

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const parseTime = (value: string) => {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (!match || Number(match[1]) > 23) return null;
  return match[1].padStart(2, "0") + ":" + match[2];
};

export function parseMarkdownTodos(sourceFile: string, markdown: string): MarkdownTodoParseResult {
  const items: MarkdownTodoCandidate[] = [];
  const issues: MarkdownTodoIssue[] = [];
  const occurrences = new Map<string, number>();
  let checkboxCount = 0;
  let inComment = false;
  let fence = "";

  markdown.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, index) => {
    const sourceLine = index + 1;
    const trimmed = line.trim();
    if (inComment) { if (trimmed.includes("-->")) inComment = false; return; }
    if (trimmed.includes("<!--")) { if (!trimmed.includes("-->")) inComment = true; return; }
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0];
      else if (fence === fenceMatch[1][0]) fence = "";
      return;
    }
    if (fence) return;

    const task = /^\s*[-*+]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (!task) return;
    checkboxCount++;
    const parts = task[2].split("|").map((part) => part.trim());
    const title = parts.shift() ?? "";
    const issue = (reason: string) => issues.push({ sourceFile, sourceLine, reason });
    if (!title) { issue("事项名称为空"); return; }
    const fields = new Map<string, string>();
    for (const part of parts) {
      const field = /^([^=:：]+)\s*[=:：]\s*(.*)$/.exec(part);
      if (!field) { issue(`字段格式不正确：${part || "空字段"}`); return; }
      const rawKey = field[1].trim().toLowerCase();
      const key = ["日期", "计划日期", "date", "due"].includes(rawKey) ? "date"
        : ["时间", "time"].includes(rawKey) ? "time"
          : ["优先级", "priority"].includes(rawKey) ? "priority"
            : ["说明", "描述", "description", "note"].includes(rawKey) ? "description" : "";
      if (!key) { issue(`不认识的字段：${field[1].trim()}`); return; }
      if (fields.has(key)) { issue(`字段重复：${field[1].trim()}`); return; }
      fields.set(key, field[2].trim());
    }
    const planDate = fields.get("date") ?? "";
    if (!validDate(planDate)) { issue("日期缺失或无效，请写成 日期=YYYY-MM-DD"); return; }
    const time = fields.has("time") ? parseTime(fields.get("time") ?? "") : "18:00";
    if (!time) { issue("时间无效，请写成 时间=HH:MM"); return; }
    const priorityValue = (fields.get("priority") ?? "中").toLowerCase();
    const priority = ["高", "high"].includes(priorityValue) ? "high" : ["中", "medium"].includes(priorityValue) ? "medium" : ["低", "low"].includes(priorityValue) ? "low" : null;
    if (!priority) { issue("优先级只能是高、中或低"); return; }

    const rawKey = trimmed.toLowerCase();
    const occurrence = (occurrences.get(rawKey) ?? 0) + 1;
    occurrences.set(rawKey, occurrence);
    items.push({
      title, description: fields.get("description") ?? "", priority, planDate, time,
      status: "action", completed: task[1].toLowerCase() === "x",
      importSourceKey: JSON.stringify([sourceFile.toLowerCase(), rawKey, occurrence]),
      sourceFile, sourceLine,
    });
  });
  return { items, issues, checkboxCount };
}
