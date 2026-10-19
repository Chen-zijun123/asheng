import type { TimelineLinkControl, TimelineLinkManual, TimelineLinkPoint as Point, TimelineLinkSide as Side } from "../models";

export type CardRect = { id: number; left: number; top: number; right: number; bottom: number };
export type LinkGeometry = { fromSide: Side; toSide: Side; points: Point[]; score: number };
export const sides: Side[] = ["top", "right", "bottom", "left"];
// Nearby cards (especially stacked tasks on one day) still need a usable gap.
const pad = 4;
const leg = 6;
const bendCost = 30;
const direction: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

export const portPoint = (card: CardRect, side: Side): Point => ({
  x: side === "left" ? card.left : side === "right" ? card.right : (card.left + card.right) / 2,
  y: side === "top" ? card.top : side === "bottom" ? card.bottom : (card.top + card.bottom) / 2,
});
export const outerPoint = (point: Point, side: Side): Point => ({ x: point.x + direction[side].x * leg, y: point.y + direction[side].y * leg });
export function routeThroughLane(start: Point, end: Point, fromSide: Side, toSide: Side, axis: "horizontal" | "vertical", lane: number): Point[] {
  const fromOuter = outerPoint(start, fromSide), toOuter = outerPoint(end, toSide);
  return compactPath(axis === "horizontal"
    ? [start, fromOuter, { x: fromOuter.x, y: lane }, { x: toOuter.x, y: lane }, toOuter, end]
    : [start, fromOuter, { x: lane, y: fromOuter.y }, { x: lane, y: toOuter.y }, toOuter, end]);
}
const terminalPoints = (start: Point, end: Point, fromSide: Side, toSide: Side): [Point, Point] => {
  const from = direction[fromSide], to = direction[toSide];
  const facing = from.x === -to.x && from.y === -to.y;
  const separation = (end.x - start.x) * from.x + (end.y - start.y) * from.y;
  const distance = facing && separation > 0 ? Math.min(leg, separation / 2) : leg;
  return [
    { x: start.x + from.x * distance, y: start.y + from.y * distance },
    { x: end.x + to.x * distance, y: end.y + to.y * distance },
  ];
};
export const pathFor = (points: Point[]) => points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");

export function compactPath(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    if (result.length && Math.abs(point.x - result[result.length - 1].x) < .2 && Math.abs(point.y - result[result.length - 1].y) < .2) continue;
    result.push(point);
    while (result.length >= 3) {
      const [a, b, c] = result.slice(-3);
      if ((Math.abs(a.x - b.x) < .2 && Math.abs(b.x - c.x) < .2) || (Math.abs(a.y - b.y) < .2 && Math.abs(b.y - c.y) < .2)) result.splice(result.length - 2, 1);
      else break;
    }
  }
  return result;
}

class MinHeap {
  private items: Array<{ state: number; cost: number }> = [];
  get size() { return this.items.length; }
  push(item: { state: number; cost: number }) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent].cost <= item.cost) break;
      items[index] = items[parent]; index = parent;
    }
    items[index] = item;
  }
  pop() {
    const items = this.items;
    const first = items[0];
    const last = items.pop();
    if (!items.length || !last) return first;
    let index = 0;
    while (index * 2 + 1 < items.length) {
      let child = index * 2 + 1;
      if (child + 1 < items.length && items[child + 1].cost < items[child].cost) child++;
      if (items[child].cost >= last.cost) break;
      items[index] = items[child]; index = child;
    }
    items[index] = last;
    return first;
  }
}

const sortedCoordinates = (values: number[]) => [...new Set(values.map((value) => Math.round(value * 10) / 10))].sort((a, b) => a - b);
const inside = (point: Point, rect: CardRect) => point.x > rect.left + .1 && point.x < rect.right - .1 && point.y > rect.top + .1 && point.y < rect.bottom - .1;
const crosses = (a: Point, b: Point, rect: CardRect) => {
  if (Math.abs(a.y - b.y) < .1) return a.y > rect.top + .1 && a.y < rect.bottom - .1 && Math.max(a.x, b.x) > rect.left + .1 && Math.min(a.x, b.x) < rect.right - .1;
  return a.x > rect.left + .1 && a.x < rect.right - .1 && Math.max(a.y, b.y) > rect.top + .1 && Math.min(a.y, b.y) < rect.bottom - .1;
};
const segmentPenalty = (a: Point, b: Point, routes: Point[][]) => {
  let penalty = 0;
  const horizontal = Math.abs(a.y - b.y) < .1;
  for (const route of routes) for (let index = 0; index < route.length - 1; index++) {
    const c = route[index], d = route[index + 1];
    const otherHorizontal = Math.abs(c.y - d.y) < .1;
    if (horizontal === otherHorizontal) {
      const lane = horizontal ? Math.abs(a.y - c.y) : Math.abs(a.x - c.x);
      const overlap = horizontal ? Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
        : Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
      if (lane < 9 && overlap > 0) penalty += Math.min(90, overlap * .65);
    } else {
      const h1 = horizontal ? a : c, h2 = horizontal ? b : d, v1 = horizontal ? c : a, v2 = horizontal ? d : b;
      if (v1.x > Math.min(h1.x, h2.x) + 2 && v1.x < Math.max(h1.x, h2.x) - 2 && h1.y > Math.min(v1.y, v2.y) + 2 && h1.y < Math.max(v1.y, v2.y) - 2) penalty += 12;
    }
  }
  return penalty;
};

function routeBetween(start: Point, end: Point, fromSide: Side, toSide: Side, cards: CardRect[], occupied: Point[][]): { points: Point[]; score: number } | null {
  const obstacles = cards.map((card) => ({ ...card, left: card.left - pad, right: card.right + pad, top: card.top - pad, bottom: card.bottom + pad }));
  if (obstacles.some((rect) => inside(start, rect) || inside(end, rect))) return null;
  const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x), top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
  const relevant = obstacles.filter((rect) => rect.right >= left - 170 && rect.left <= right + 170 && rect.bottom >= top - 170 && rect.top <= bottom + 170);
  const xs = sortedCoordinates([start.x, end.x, left - 52, right + 52, ...relevant.flatMap((rect) => [rect.left, rect.right])]);
  const ys = sortedCoordinates([start.y, end.y, top - 52, bottom + 52, ...relevant.flatMap((rect) => [rect.top, rect.bottom])]);
  if (xs.length * ys.length > 35_000) return null;
  const width = xs.length;
  const indexOf = (x: number, y: number) => y * width + x;
  const startX = xs.findIndex((x) => Math.abs(x - start.x) < .11), startY = ys.findIndex((y) => Math.abs(y - start.y) < .11);
  const endX = xs.findIndex((x) => Math.abs(x - end.x) < .11), endY = ys.findIndex((y) => Math.abs(y - end.y) < .11);
  if (startX < 0 || startY < 0 || endX < 0 || endY < 0) return null;
  const startNode = indexOf(startX, startY), endNode = indexOf(endX, endY);
  const count = width * ys.length * 3;
  const distance = new Float64Array(count).fill(Infinity);
  const previous = new Int32Array(count).fill(-1);
  const heap = new MinHeap();
  const startDir = fromSide === "left" || fromSide === "right" ? 1 : 2;
  const initial = startNode * 3 + startDir;
  distance[initial] = 0;
  heap.push({ state: initial, cost: 0 });
  let winning = -1;
  while (heap.size) {
    const current = heap.pop()!;
    if (current.cost > distance[current.state] + .01) continue;
    const node = Math.floor(current.state / 3), previousDir = current.state % 3;
    if (node === endNode) { winning = current.state; break; }
    const xIndex = node % width, yIndex = Math.floor(node / width);
    const a = { x: xs[xIndex], y: ys[yIndex] };
    for (const [dx, dy, nextDir] of [[-1, 0, 1], [1, 0, 1], [0, -1, 2], [0, 1, 2]]) {
      const nx = xIndex + dx, ny = yIndex + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= ys.length) continue;
      const b = { x: xs[nx], y: ys[ny] };
      if (relevant.some((rect) => inside(b, rect) || crosses(a, b, rect))) continue;
      const nextNode = indexOf(nx, ny), nextState = nextNode * 3 + nextDir;
      const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      const cost = current.cost + length + (previousDir !== nextDir ? bendCost : 0) + segmentPenalty(a, b, occupied);
      if (cost + .01 < distance[nextState]) {
        distance[nextState] = cost;
        previous[nextState] = current.state;
        heap.push({ state: nextState, cost });
      }
    }
  }
  if (winning < 0) return null;
  const points: Point[] = [];
  for (let state = winning; state >= 0; state = previous[state]) {
    const node = Math.floor(state / 3);
    points.push({ x: xs[node % width], y: ys[Math.floor(node / width)] });
  }
  points.reverse();
  const lastDir = winning % 3;
  const targetDir = toSide === "left" || toSide === "right" ? 1 : 2;
  return { points: compactPath(points), score: distance[winning] + (lastDir !== targetDir ? bendCost : 0) };
}

export function autoRoute(cards: CardRect[], fromId: number, toId: number, fromChoices: Side[], toChoices: Side[], occupied: Point[][] = []): LinkGeometry | null {
  const fromCard = cards.find((card) => card.id === fromId), toCard = cards.find((card) => card.id === toId);
  if (!fromCard || !toCard) return null;
  let best: LinkGeometry | null = null;
  for (const fromSide of fromChoices) for (const toSide of toChoices) {
    const start = portPoint(fromCard, fromSide), end = portPoint(toCard, toSide);
    const [startOuter, endOuter] = terminalPoints(start, end, fromSide, toSide);
    const route = routeBetween(startOuter, endOuter, fromSide, toSide, cards, occupied);
    if (!route) continue;
    // Keep the short terminal legs as separate vertices so dragging a straight
    // connector can create a local dogleg without changing its attachment side.
    const points = [start, ...route.points, end];
    const score = route.score + leg * 2 + (fromSide === toSide ? 6 : 0);
    if (!best || score < best.score) best = { fromSide, toSide, points, score };
  }
  if (best) return best;
  // A very crowded canvas can exceed the routing grid budget. Keep a visible
  // orthogonal connector instead of silently dropping the relationship.
  const topLane = Math.min(...cards.map((card) => card.top)) - 24;
  const bottomLane = Math.max(...cards.map((card) => card.bottom)) + 24;
  const leftLane = Math.min(...cards.map((card) => card.left)) - 24;
  const rightLane = Math.max(...cards.map((card) => card.right)) + 24;
  for (const fromSide of fromChoices) for (const toSide of toChoices) {
    const start = portPoint(fromCard, fromSide), end = portPoint(toCard, toSide);
    const [a, b] = terminalPoints(start, end, fromSide, toSide);
    const options = [
      [a, { x: a.x, y: b.y }, b], [a, { x: b.x, y: a.y }, b],
      [a, { x: a.x, y: topLane }, { x: b.x, y: topLane }, b],
      [a, { x: a.x, y: bottomLane }, { x: b.x, y: bottomLane }, b],
      [a, { x: leftLane, y: a.y }, { x: leftLane, y: b.y }, b],
      [a, { x: rightLane, y: a.y }, { x: rightLane, y: b.y }, b],
    ];
    for (const option of options) {
      const route = compactPath(option);
      let score = route.length * bendCost;
      for (let index = 0; index < route.length - 1; index++) {
        const p = route[index], q = route[index + 1];
        score += Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + segmentPenalty(p, q, occupied);
        score += cards.filter((card) => crosses(p, q, card)).length * 10_000;
      }
      if (!best || score < best.score) best = { fromSide, toSide, points: [start, ...route, end], score };
    }
  }
  return best;
}

export function nearestSegment(points: Point[], cursor: Point): { index: number; point: Point } {
  let nearest = 0, distance = Infinity, projection = points[0];
  for (let index = 0; index < points.length - 1; index++) {
    const a = points[index], b = points[index + 1], dx = b.x - a.x, dy = b.y - a.y;
    const ratio = Math.max(0, Math.min(1, ((cursor.x - a.x) * dx + (cursor.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const point = { x: a.x + ratio * dx, y: a.y + ratio * dy };
    const score = Math.hypot(cursor.x - point.x, cursor.y - point.y);
    if (score < distance) { distance = score; nearest = index; projection = point; }
  }
  return { index: nearest, point: projection };
}

export function controlledPath(base: Point[], controls: TimelineLinkControl[]): Point[] {
  const path: Point[] = [base[0]];
  for (let index = 0; index < base.length - 1; index++) {
    const a = base[index], b = base[index + 1];
    const horizontal = Math.abs(a.y - b.y) < .2;
    const onSegment = controls.filter((control) => control.segment === index).sort((left, right) =>
      horizontal ? (left.point.x - right.point.x) * Math.sign(b.x - a.x || 1) : (left.point.y - right.point.y) * Math.sign(b.y - a.y || 1));
    let current = a;
    for (const control of onSegment) {
      const target = control.point;
      path.push(horizontal ? { x: target.x, y: current.y } : { x: current.x, y: target.y }, target);
      current = target;
    }
    if (onSegment.length) path.push(horizontal ? { x: b.x, y: current.y } : { x: current.x, y: b.y });
    path.push(b);
  }
  return compactPath(path);
}

export function restoreManualParts(manual: TimelineLinkManual, start: Point, end: Point): { base: Point[]; controls: TimelineLinkControl[] } {
  const mapAxis = (value: number, oldStart: number, oldEnd: number, newStart: number, newEnd: number) =>
    Math.abs(oldEnd - oldStart) > 12 ? newStart + (value - oldStart) * (newEnd - newStart) / (oldEnd - oldStart) : value + ((newStart - oldStart) + (newEnd - oldEnd)) / 2;
  const mapPoint = (point: Point) => ({
    x: mapAxis(point.x, manual.start.x, manual.end.x, start.x, end.x),
    y: mapAxis(point.y, manual.start.y, manual.end.y, start.y, end.y),
  });
  const base = (manual.base ?? manual.points).map(mapPoint);
  base[0] = start;
  base[base.length - 1] = end;
  return { base, controls: (manual.controls ?? []).map((control) => ({ segment: control.segment, point: mapPoint(control.point) })) };
}

export function restoreManual(manual: TimelineLinkManual, start: Point, end: Point): Point[] {
  if (manual.base && manual.controls?.length) {
    const { base, controls } = restoreManualParts(manual, start, end);
    return controlledPath(base, controls);
  }
  const mapAxis = (value: number, oldStart: number, oldEnd: number, newStart: number, newEnd: number) =>
    Math.abs(oldEnd - oldStart) > 12 ? newStart + (value - oldStart) * (newEnd - newStart) / (oldEnd - oldStart) : value + ((newStart - oldStart) + (newEnd - oldEnd)) / 2;
  const points = manual.points.map((point) => ({
    x: mapAxis(point.x, manual.start.x, manual.end.x, start.x, end.x),
    y: mapAxis(point.y, manual.start.y, manual.end.y, start.y, end.y),
  }));
  points[0] = start;
  points[points.length - 1] = end;
  const repaired: Point[] = [points[0]];
  for (let index = 1; index < points.length; index++) {
    const previous = repaired[repaired.length - 1], next = points[index];
    if (Math.abs(previous.x - next.x) > .2 && Math.abs(previous.y - next.y) > .2) {
      const oldPrevious = manual.points[Math.max(0, index - 1)], oldNext = manual.points[index];
      repaired.push(Math.abs(oldPrevious.x - oldNext.x) >= Math.abs(oldPrevious.y - oldNext.y) ? { x: next.x, y: previous.y } : { x: previous.x, y: next.y });
    }
    repaired.push(next);
  }
  return compactPath(repaired);
}

export function moveSegment(points: Point[], index: number, delta: number): Point[] {
  const a = points[index], b = points[index + 1];
  if (!a || !b || index < 0 || index >= points.length - 1) return points;
  const horizontal = Math.abs(a.y - b.y) < .2;
  const before = points[index - 1], after = points[index + 2];
  const canShift = before && after && (horizontal ? Math.abs(before.x - a.x) < .2 && Math.abs(after.x - b.x) < .2
    : Math.abs(before.y - a.y) < .2 && Math.abs(after.y - b.y) < .2);
  if (canShift) return compactPath(points.map((point, position) => position === index || position === index + 1
    ? horizontal ? { x: point.x, y: point.y + delta } : { x: point.x + delta, y: point.y }
    : point));
  const shiftedA = horizontal ? { x: a.x, y: a.y + delta } : { x: a.x + delta, y: a.y };
  const shiftedB = horizontal ? { x: b.x, y: b.y + delta } : { x: b.x + delta, y: b.y };
  return compactPath([...points.slice(0, index + 1), shiftedA, shiftedB, ...points.slice(index + 1)]);
}
