import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/modules/markdownTodoImport.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const exports = {};
new Function("exports", compiled)(exports);

const markdown = `# 计划
\`\`\`md
- [ ] 代码示例 | 日期=2026-10-17
\`\`\`
<!--
- [ ] 注释示例 | 日期=2026-10-17
-->
- [ ] 完成网站首页 | 日期=2026-10-20 | 时间=9:05 | 优先级=高 | 说明=先确定布局
- [x] 整理资料 | 日期=2026-10-21
- [ ] 缺日期
- [ ] 无效日期 | 日期=2026-02-29
- [ ] 重复字段 | 日期=2026-10-20 | 日期=2026-10-21
`;
const result = exports.parseMarkdownTodos("tasks.md", markdown);
assert.equal(result.checkboxCount, 5);
assert.equal(result.items.length, 2);
assert.equal(result.issues.length, 3);
assert.equal(result.items[0].title, "完成网站首页");
assert.equal(result.items[0].time, "09:05");
assert.equal(result.items[0].priority, "high");
assert.equal(result.items[0].description, "先确定布局");
assert.equal(result.items[1].completed, true);
assert.equal(result.items[1].time, "18:00");
assert.equal(result.items[1].priority, "medium");
assert.equal(exports.parseMarkdownTodos("tasks.md", markdown).items[0].importSourceKey, result.items[0].importSourceKey);
const template = readFileSync(new URL("../src/assets/待办导入模板.md", import.meta.url), "utf8");
assert.equal(exports.parseMarkdownTodos("模板.md", template).items.length, 0);
console.log("Markdown 待办解析测试通过");
