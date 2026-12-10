import { useEffect, useRef } from "react";

type Vec3 = [number, number, number];

const SPHERE = buildGeodesic(3);
const STRANDS = buildStrands(1100);

export function EnergyCore({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const started = performance.now();

    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const pixelWidth = Math.max(1, Math.floor(width * dpr));
      const pixelHeight = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      const time = reduced ? 1.2 : (now - started) / 1000 * (activeRef.current ? 1.45 : 1);
      paintCore(context, width, height, time, activeRef.current);
      if (!reduced) frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvasRef} className="energy-core" aria-hidden="true" />;
}

function paintCore(context: CanvasRenderingContext2D, width: number, height: number, time: number, active: boolean) {
  const cx = width / 2;
  const cy = height * 0.48;
  const unit = Math.min(width, height);
  const ring = unit * 0.38;
  const boost = active ? 1.2 : 1;

  const corner = context.createRadialGradient(width * 0.18, height * 0.82, 0, width * 0.28, height * 0.78, unit * 0.55);
  corner.addColorStop(0, "rgba(18, 92, 84, 0.55)");
  corner.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = corner;
  context.fillRect(0, 0, width, height);

  drawSoftArc(context, cx, cy, ring * 0.55, 0.15, "rgba(90, 210, 198, 0.1)");
  drawSoftArc(context, cx, cy, ring * 0.68, -0.4, "rgba(110, 220, 206, 0.13)");
  drawSoftArc(context, cx, cy, ring * 0.8, 0.8, "rgba(80, 190, 180, 0.08)");

  drawRibbon(context, cx, cy, ring, time, 0.84, 1.1, `rgba(16, 145, 138, ${0.38 * boost})`);
  drawRibbon(context, cx, cy, ring * 0.96, time, 0.9, 1.08, `rgba(64, 225, 210, ${0.22 * boost})`);
  strokeRibbonEdge(context, cx, cy, ring, time, 1.1, `rgba(226, 255, 250, ${0.95 * boost})`, 1.8);
  strokeRibbonEdge(context, cx, cy, ring, time, 0.84, `rgba(160, 255, 238, ${0.7 * boost})`, 1.3);
  strokeRibbonEdge(context, cx, cy, ring * 0.96, time, 1.08, `rgba(190, 255, 244, ${0.55 * boost})`, 1.1);

  context.globalCompositeOperation = "lighter";
  context.lineCap = "round";
  for (const strand of STRANDS) {
    const angle = strand.angle + time * strand.speed;
    const radius = ring * centerWave(angle, time) * (0.88 + strand.across * 0.2);
    const length = strand.length;
    const x1 = cx + Math.cos(angle) * radius;
    const y1 = cy + Math.sin(angle) * radius;
    const x2 = cx + Math.cos(angle + length) * radius;
    const y2 = cy + Math.sin(angle + length) * radius;
    context.strokeStyle = `rgba(${strand.color}, ${strand.alpha * boost})`;
    context.lineWidth = strand.width;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }
  context.globalCompositeOperation = "source-over";

  paintSphere(context, cx, cy, unit * 0.112, time);
}

function drawRibbon(context: CanvasRenderingContext2D, cx: number, cy: number, ring: number, time: number, inner: number, outer: number, color: string) {
  traceBand(context, cx, cy, ring, time, inner, outer);
  context.fillStyle = color;
  context.fill();
}

function strokeRibbonEdge(context: CanvasRenderingContext2D, cx: number, cy: number, ring: number, time: number, scale: number, color: string, width: number) {
  const steps = 240;
  context.beginPath();
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = ring * centerWave(angle, time) * scale;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.shadowColor = "rgba(90, 255, 232, 0.8)";
  context.shadowBlur = 14;
  context.stroke();
  context.shadowBlur = 0;
}

function traceBand(context: CanvasRenderingContext2D, cx: number, cy: number, ring: number, time: number, inner: number, outer: number) {
  const steps = 240;
  context.beginPath();
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = ring * centerWave(angle, time) * outer;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  for (let index = steps; index >= 0; index -= 1) {
    const angle = (index / steps) * Math.PI * 2;
    const thickness = 1 + 0.04 * Math.sin(angle * 4 + time * 0.5);
    const radius = ring * centerWave(angle, time) * inner * thickness;
    context.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }
  context.closePath();
}

function centerWave(angle: number, time: number) {
  return 1
    + 0.045 * Math.sin(angle * 3 + time * 0.4)
    + 0.026 * Math.sin(angle * 6 - time * 0.22);
}

function drawSoftArc(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, shift: number, color: string) {
  context.beginPath();
  context.arc(cx, cy, radius, shift, shift + Math.PI * 1.65);
  context.strokeStyle = color;
  context.lineWidth = 2.2;
  context.shadowColor = "rgba(80, 210, 198, 0.45)";
  context.shadowBlur = 10;
  context.stroke();
  context.shadowBlur = 0;
}

function paintSphere(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, time: number) {
  const glass = context.createRadialGradient(cx - radius * 0.25, cy - radius * 0.3, radius * 0.05, cx, cy, radius * 1.05);
  glass.addColorStop(0, "rgba(150, 255, 242, 0.16)");
  glass.addColorStop(0.7, "rgba(20, 80, 78, 0.05)");
  glass.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = glass;
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.fill();

  const yaw = time * 0.28;
  const pitch = 0.58 + Math.sin(time * 0.18) * 0.05;
  const projected = SPHERE.verts.map((vertex) => {
    const rotated = rotate(vertex, pitch, yaw);
    return { x: cx + rotated[0] * radius, y: cy + rotated[1] * radius, z: rotated[2] };
  });
  context.lineWidth = Math.max(0.7, radius / 78);
  for (const [start, end] of SPHERE.lines) {
    const a = projected[start];
    const b = projected[end];
    const depth = (a.z + b.z) / 2;
    context.strokeStyle = `rgba(168, 255, 242, ${Math.max(0.16, 0.22 + depth * 0.5)})`;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
  for (const point of projected) {
    if (point.z < 0.05) continue;
    context.fillStyle = `rgba(220, 255, 250, ${0.35 + point.z * 0.55})`;
    context.beginPath();
    context.arc(point.x, point.y, 0.7 + point.z * 0.45, 0, Math.PI * 2);
    context.fill();
  }
}

function buildStrands(count: number) {
  const colors = ["186, 255, 246", "96, 230, 214", "40, 180, 168"];
  return Array.from({ length: count }, (_, index) => ({
    angle: hash(index + 1) * Math.PI * 2,
    across: hash(index + 9),
    speed: 0.05 + hash(index + 4) * 0.04,
    length: 0.02 + hash(index + 6) * 0.045,
    width: 0.6 + hash(index + 8) * 1.1,
    alpha: 0.12 + hash(index + 12) * 0.38,
    color: colors[index % colors.length],
  }));
}

function buildGeodesic(frequency: number) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const verts: Vec3[] = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map(normalize);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let step = 0; step < frequency; step += 1) {
    const cache = new Map<string, number>();
    const next: number[][] = [];
    const midpoint = (a: number, b: number) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const existing = cache.get(key);
      if (existing !== undefined) return existing;
      verts.push(normalize([
        (verts[a][0] + verts[b][0]) / 2,
        (verts[a][1] + verts[b][1]) / 2,
        (verts[a][2] + verts[b][2]) / 2,
      ]));
      const index = verts.length - 1;
      cache.set(key, index);
      return index;
    };
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const seen = new Set<string>();
  const lines: Array<[number, number]> = [];
  for (const [a, b, c] of faces) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push([i, j]);
    }
  }
  return { verts, lines };
}

function rotate(vertex: Vec3, pitch: number, yaw: number): Vec3 {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const x1 = vertex[0] * cosYaw + vertex[2] * sinYaw;
  const z1 = -vertex[0] * sinYaw + vertex[2] * cosYaw;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  return [x1, vertex[1] * cosPitch - z1 * sinPitch, vertex[1] * sinPitch + z1 * cosPitch];
}

function normalize(vertex: number[]): Vec3 {
  const length = Math.hypot(vertex[0], vertex[1], vertex[2]) || 1;
  return [vertex[0] / length, vertex[1] / length, vertex[2] / length];
}

function hash(index: number) {
  const value = Math.sin(index * 127.1) * 43758.5453;
  return value - Math.floor(value);
}
