const endpoint = process.env.TIMELINE_CDP ?? "http://127.0.0.1:9223";
const pages = await (await fetch(`${endpoint}/json`)).json();
const page = pages.find((item) => item.type === "page" && item.url.includes("view=timeline"));
if (!page) throw new Error("Timeline test page not found");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
};
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const mouse = (type, x, y, buttons = 0) => call("Input.dispatchMouseEvent", {
  type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: type === "mouseMoved" ? 0 : 1,
});

const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const today = new Date(), later = new Date(today);
later.setDate(later.getDate() + 5);
const todos = [
  { id: 99, title: "上方事项一", description: "", priority: "medium", planDate: dayKey(today), time: "08:00", status: "action", completed: false },
  { id: 100, title: "上方事项二", description: "", priority: "medium", planDate: dayKey(today), time: "09:00", status: "action", completed: false },
  { id: 101, title: "拖动起点", description: "", priority: "medium", planDate: dayKey(today), time: "10:00", status: "action", completed: false },
  { id: 102, title: "拖动终点", description: "", priority: "medium", planDate: dayKey(later), time: "10:00", status: "action", completed: false },
];
await evaluate(`localStorage.setItem("asheng-todos-v2", ${JSON.stringify(JSON.stringify(todos))}); localStorage.setItem("asheng-timeline-links-v1", ${JSON.stringify(JSON.stringify([{ fromId: 101, toId: 102, fromSide: "right", toSide: "bottom", fromFixed: true, toFixed: true }]))}); localStorage.setItem("asheng-settings-v2", JSON.stringify({showOnboarding:false})); location.reload()`);
await pause(1000);
await evaluate(`document.querySelector(".timeline-scroll").scrollTop = 260`);
await pause(150);

const geometry = await evaluate(`(() => {
  const path = document.querySelector(".timeline-link-hit");
  if (!path) return null;
  const points = [...path.getAttribute("d").matchAll(/(?:M|L)\\s+([\\d.-]+)\\s+([\\d.-]+)/g)].map((match) => ({ x: +match[1], y: +match[2] }));
  const matrix = path.getScreenCTM();
  const screen = (point) => ({ x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f });
  const segments = points.slice(0, -1).map((point, index) => ({ index, length: Math.abs(points[index + 1].x - point.x), horizontal: Math.abs(points[index + 1].y - point.y) < 1 }));
  const segment = segments.filter((item) => item.horizontal).sort((a, b) => b.length - a.length)[0];
  if (!segment) return { points };
  const viewport = document.querySelector(".timeline-scroll").getBoundingClientRect();
  const a = screen(points[segment.index]), b = screen(points[segment.index + 1]);
  const middle = { x: Math.max(viewport.left + 60, Math.min((a.x + b.x) / 2, viewport.right - 60)), y: a.y };
  return { points, middle, viewport: { left: viewport.left, right: viewport.right, top: viewport.top, bottom: viewport.bottom }, start: screen(points[0]), end: screen(points.at(-1)) };
})()`);
if (!geometry?.middle) throw new Error(`No visible horizontal link: ${JSON.stringify(geometry)}`);
const { x, y } = geometry.middle;
if ((await evaluate(`document.elementFromPoint(${x}, ${y})?.getAttribute("class")`)) !== "timeline-link-hit") throw new Error("Test line is outside the viewport");
await mouse("mouseMoved", x, y);
await mouse("mousePressed", x, y, 1);
await mouse("mouseReleased", x, y);
await pause(150);
if ((await evaluate(`document.querySelectorAll(".timeline-link-endpoint-hit").length`)) !== 2) throw new Error("Link selection failed");
await mouse("mousePressed", x, y, 1);
for (let step = 1; step <= 8; step++) await mouse("mouseMoved", x, y + step * 8, 1);
const during = await evaluate(`document.querySelector(".timeline-link-curve")?.getAttribute("d")`);
await mouse("mouseReleased", x, y + 64);
await pause(900);
const after = await evaluate(`({ path: document.querySelector(".timeline-link-curve")?.getAttribute("d"), links: JSON.parse(localStorage.getItem("asheng-timeline-links-v1")) })`);
if (!during || !after.links[0]?.manual || after.path === pathForGeometry(geometry.points)) throw new Error("Segment drag did not persist");
await evaluate(`([...document.querySelectorAll('.timeline-link-tools button')].find((button) => button.textContent === '虚线')).click()`);
await pause(900);
const dashed = await evaluate(`({style:JSON.parse(localStorage.getItem('asheng-timeline-links-v1'))[0].style, className:document.querySelector('.timeline-link-curve').getAttribute('class'), dash:document.querySelector('.timeline-link-curve').getAttribute('stroke-dasharray')})`);
if (dashed.style !== 'dashed' || !dashed.className.includes('is-dashed') || dashed.dash !== '8 10') throw new Error(`Dashed style did not persist: ${JSON.stringify(dashed)}`);

await evaluate(`(() => { const viewport=document.querySelector(".timeline-scroll"); const end=document.querySelectorAll(".timeline-link-endpoint-hit")[1]; const point=end.getBoundingClientRect(); viewport.scrollLeft += point.x - viewport.getBoundingClientRect().right + 180; })()`);
await pause(350);
const ports = await evaluate(`(() => { const end=document.querySelectorAll(".timeline-link-endpoint-hit")[1].getBoundingClientRect(); const left=document.querySelector('.time-branch-card[data-todo-id="102"] .timeline-link-port.left').getBoundingClientRect(); return {end:{x:end.x+end.width/2,y:end.y+end.height/2},left:{x:left.x+left.width/2,y:left.y+left.height/2},viewport:document.querySelector('.timeline-scroll').getBoundingClientRect().toJSON()} })()`);
await mouse("mouseMoved", ports.end.x, ports.end.y);
await mouse("mousePressed", ports.end.x, ports.end.y, 1);
await mouse("mouseMoved", ports.end.x - 100, ports.end.y - 40, 1);
await mouse("mouseMoved", ports.left.x - 35, ports.left.y, 1);
await mouse("mouseMoved", ports.left.x, ports.left.y, 1);
await mouse("mouseReleased", ports.left.x, ports.left.y);
await pause(900);
const reattached = await evaluate(`({ path: document.querySelector(".timeline-link-curve")?.getAttribute("d"), link: JSON.parse(localStorage.getItem("asheng-timeline-links-v1"))[0] })`);
if (reattached.link?.toSide !== "left" || !reattached.link.manual) throw new Error("Endpoint switch did not keep a manual lane");
const lanePoints = reattached.link.manual.points;
if (!lanePoints.slice(0, -1).some((point, index) => Math.abs(point.y - lanePoints[index + 1].y) < 1 && Math.abs(point.y - reattached.link.manual.end.y) < 1 && Math.abs(point.x - lanePoints[index + 1].x) > 50)) throw new Error("Reattached line is not on the released lane");
await evaluate(`location.reload()`);
await pause(900);
const persisted = await evaluate(`JSON.parse(localStorage.getItem("asheng-timeline-links-v1"))[0]`);
if (persisted.toSide !== "left" || persisted.style !== "dashed" || !persisted.manual || JSON.stringify(persisted.manual.points) !== JSON.stringify(lanePoints)) throw new Error("Manual route or dashed style did not survive reload");
console.log("PASS: line drag, dashed style, same-card port switch, and reload persistence");
socket.close();

function pathForGeometry(points) { return points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" "); }
