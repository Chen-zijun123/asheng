# 实施记录

## 技术栈

- Tauri 2、React、TypeScript、Vite
- SQLite 与全文搜索
- Tiptap 编辑器和自定义 WikiLink
- Excalidraw 白板
- React Flow 工作流
- Cytoscape.js 笔记关系图
- Web Audio API 与本地文件访问

## 数据目录

NOVA Desk 数据目录包含 nova.db、assets、whiteboards、workflows、backups 和 logs。

音乐文件不进入备份包；备份只保存曲库索引、播放列表和应用创建的数据。

## 里程碑

- M0：交互原型与视觉基线
- M1：Tauri 桌面骨架、SQLite、窗口与托盘
- M2：待办、番茄钟、提醒和独立悬浮窗
- M3：日记、笔记、WikiLink、全文搜索和关系图
- M4：白板、工作流和演示模式
- M5：本地音乐、歌词、氛围效果和番茄联动
- M6：备份恢复、自动保存、测试与 Windows 安装包
