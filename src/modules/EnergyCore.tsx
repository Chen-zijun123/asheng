import { useEffect, useRef } from "react";

type Vec3 = [number, number, number];

const SPHERE = buildGeodesic(3);
const DUST = buildRingParticles(4200);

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
      const time = reduced ? 0.8 : (now - started) / 1000 * (activeRef.current ? 1.55 : 1);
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
  const cy = height / 2;
  const unit = Math.min(width, height);
  const ring = unit * 0.36;
  const boost = active ? 1.25 : 1;

  const haze = context.createRadialGradient(cx, cy, ring * 0.2, cx, cy, ring * 1.05);
  haze.addColorStop(0, "rgba(18, 90, 86, 0.35)");
  haze.addColorStop(0.55, "rgba(8, 40, 40, 0.12)");
  haze.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = haze;
  context.beginPath();
  context.arc(cx, cy, ring * 1.05, 0, Math.PI * 2);
  context.fill();

  context.lineWidth = 1;
  for (const band of [0.46, 0.58, 0.7, 0.82]) {
    context.strokeStyle = `rgba(110, 230, 214, ${band > 0.6 ? 0.14 : 0.08})`;
    context.beginPath();
    context.arc(cx, cy, ring * band, 0, Math.PI * 2);
    context.stroke();
  }

  drawPlasmaBand(context, cx, cy, ring, time, 0.9, 1.1, "rgba(16, 120, 114, 0.16)");
  drawPlasmaBand(context, cx, cy, ring, time, 0.94, 1.06, `rgba(48, 210, 196, ${0.14 * boost})`);
  strokePlasmaEdge(context, cx, cy, ring, time, 1, `rgba(70, 235, 220, ${0.22 * boost})`, Math.max(10, ring * 0.07));
  strokePlasmaEdge(context, cx, cy, ring, time, 1.055, `rgba(210, 255, 248, ${0.95 * boost})`, 1.7);
  strokePlasmaEdge(context, cx, cy, ring, time, 0.945, `rgba(170, 255, 240, ${0.7 * boost})`, 1.25);

  context.globalCompositeOperation = "lighter";
  for (const particle of DUST) {
    const spin = particle.angle + time * particle.speed;
    const radius = ring * wavy(spin, time) * particle.band;
    const x = cx + Math.cos(spin) * radius;
    const y = cy + Math.sin(spin) * radius;
    context.fillStyle = `rgba(${particle.color}, ${particle.alpha * boost})`;
    context.fillRect(x, y, particle.size, particle.size);
  }
  context.globalCompositeOperation = "source-over";

  paintSphere(context, cx, cy, unit * 0.115, time);
}

function drawPlasmaBand(context: CanvasRenderingContext2D, cx: number, cy: number, ring: number, time: number, inner: number, outer: number, color: string) {
  const steps = 220;
  context.beginPath();
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = ring * wavy(angle, time) * outer;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  for (let index = steps; index >= 0; index -= 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = ring * wavy(angle, time) * inner;
    context.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  }
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function strokePlasmaEdge(context: CanvasRenderingContext2D, cx: number, cy: number, ring: number, time: number, scale: number, color: string, width: number) {
  const steps = 220;
  context.beginPath();
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = ring * wavy(angle, time) * scale;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.shadowColor = "rgba(80, 255, 230, 0.85)";
  context.shadowBlur = 16;
  context.stroke();
  context.shadowBlur = 0;
}

function paintSphere(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, time: number) {
  const body = context.createRadialGradient(cx - radius * 0.2, cy - radius * 0.25, radius * 0.1, cx, cy, radius);
  body.addColorStop(0, "rgba(170, 255, 244, 0.28)");
  body.addColorStop(0.55, "rgba(40, 170, 160, 0.12)");
  body.addColorStop(1, "rgba(10, 40, 40, 0.02)");
  context.fillStyle = body;
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.fill();

  const yaw = time * 0.32;
  const pitch = 0.62 + Math.sin(time * 0.2) * 0.06;
  const projected = SPHERE.verts.map((vertex) => {
    const rotated = rotate(vertex, pitch, yaw);
    return { x: cx + rotated[0] * radius, y: cy + rotated[1] * radius, z: rotated[2] };
  });
  for (const [a, b, c] of SPHERE.faces) {
    const pa = projected[a];
    const pb = projected[b];
    const pc = projected[c];
    const depth = (pa.z + pb.z + pc.z) / 3;
    if (depth < -0.15) continue;
    context.fillStyle = `rgba(130, 255, 236, ${0.05 + depth * 0.16})`;
    context.beginPath();
    context.moveTo(pa.x, pa.y);
    context.lineTo(pb.x, pb.y);
    context.lineTo(pc.x, pc.y);
    context.closePath();
    context.fill();
  }
  context.lineWidth = Math.max(0.45, radius / 90);
  for (const [start, end] of SPHERE.lines) {
    const a = projected[start];
    const b = projected[end];
    const depth = (a.z + b.z) / 2;
    context.strokeStyle = `rgba(190, 255, 246, ${Math.max(0.08, 0.15 + depth * 0.55)})`;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
  for (const point of projected) {
    if (point.z < 0) continue;
    context.fillStyle = `rgba(230, 255, 252, ${0.25 + point.z * 0.7})`;
    context.beginPath();
    context.arc(point.x, point.y, 0.9 + point.z * 0.8, 0, Math.PI * 2);
    context.fill();
  }
}

function wavy(angle: number, time: number) {
  return 1
    + 0.012 * Math.sin(angle * 3 + time * 0.35)
    + 0.007 * Math.sin(angle * 6 - time * 0.22);
}

function buildRingParticles(count: number) {
  const colors = ["126, 255, 232", "64, 214, 196", "186, 255, 244", "32, 168, 154"];
  return Array.from({ length: count }, (_, index) => {
    const seed = hash(index + 1);
    return {
      angle: seed * Math.PI * 2,
      band: 0.975 + (hash(index + 19) - 0.5) * 0.07,
      speed: 0.03 + hash(index + 7) * 0.03,
      size: 0.4 + hash(index + 3) * 0.9,
      alpha: 0.08 + hash(index + 11) * 0.22,
      seed,
      color: colors[index % colors.length],
    };
  });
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
      const vertex = normalize([
        (verts[a][0] + verts[b][0]) / 2,
        (verts[a][1] + verts[b][1]) / 2,
        (verts[a][2] + verts[b][2]) / 2,
      ]);
      verts.push(vertex);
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
  return { verts, lines, faces };
}

function rotate(vertex: Vec3, pitch: number, yaw: number): Vec3 {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const x1 = vertex[0] * cosYaw + vertex[2] * sinYaw;
  const z1 = -vertex[0] * sinYaw + vertex[2] * cosYaw;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const y2 = vertex[1] * cosPitch - z1 * sinPitch;
  const z2 = vertex[1] * sinPitch + z1 * cosPitch;
  return [x1, y2, z2];
}

function normalize(vertex: number[]): Vec3 {
  const length = Math.hypot(vertex[0], vertex[1], vertex[2]) || 1;
  return [vertex[0] / length, vertex[1] / length, vertex[2] / length];
}

function hash(index: number) {
  const value = Math.sin(index * 127.1) * 43758.5453;
  return value - Math.floor(value);
}
