import { useEffect, useRef } from "react";

type Vec3 = [number, number, number];

const SPHERE = buildGeodesic(3);
const PARTICLES = buildRingParticles(3600);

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
  const cy = height / 2 + height * 0.01;
  const unit = Math.min(width, height);
  const ring = unit * 0.34;
  const glow = context.createRadialGradient(cx, cy, unit * 0.02, cx, cy, ring * 1.15);
  glow.addColorStop(0, "rgba(40, 150, 140, 0.28)");
  glow.addColorStop(0.45, "rgba(12, 70, 68, 0.12)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = glow;
  context.beginPath();
  context.arc(cx, cy, ring * 1.2, 0, Math.PI * 2);
  context.fill();

  context.lineWidth = 1;
  for (const band of [0.58, 0.74, 0.9]) {
    context.strokeStyle = `rgba(90, 214, 196, ${band === 0.74 ? 0.16 : 0.09})`;
    context.beginPath();
    context.arc(cx, cy, ring * band, 0, Math.PI * 2);
    context.stroke();
  }

  context.globalCompositeOperation = "lighter";
  for (const particle of PARTICLES) {
    const spin = particle.angle + time * particle.speed;
    const wave = 1
      + 0.11 * Math.sin(spin * 2 + time * 0.55)
      + 0.07 * Math.sin(spin * 5 - time * 0.9 + particle.seed)
      + 0.035 * Math.sin(spin * 9 + particle.seed * 3);
    const radius = ring * wave * particle.band;
    const x = cx + Math.cos(spin) * radius;
    const y = cy + Math.sin(spin) * radius * 0.97 + Math.sin(spin * 2 + particle.seed) * unit * 0.012;
    const alpha = (active ? 0.85 : 0.62) * particle.alpha;
    context.fillStyle = `rgba(${particle.color}, ${alpha})`;
    context.beginPath();
    context.arc(x, y, particle.size * (unit / 520), 0, Math.PI * 2);
    context.fill();
  }
  context.globalCompositeOperation = "source-over";

  const yaw = time * 0.35;
  const pitch = 0.55 + Math.sin(time * 0.22) * 0.08;
  const radius = unit * 0.082;
  const projected = SPHERE.verts.map((vertex) => {
    const rotated = rotate(vertex, pitch, yaw);
    return { x: cx + rotated[0] * radius, y: cy + rotated[1] * radius, z: rotated[2] };
  });
  context.lineWidth = Math.max(0.6, unit / 700);
  for (const [start, end] of SPHERE.lines) {
    const a = projected[start];
    const b = projected[end];
    const depth = (a.z + b.z) / 2;
    const alpha = 0.28 + (depth + 1) * 0.34;
    context.strokeStyle = `rgba(146, 255, 236, ${Math.max(0.12, Math.min(0.9, alpha))})`;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
}

function buildRingParticles(count: number) {
  const colors = ["126, 255, 232", "64, 214, 196", "186, 255, 244", "32, 168, 154"];
  return Array.from({ length: count }, (_, index) => {
    const seed = hash(index + 1);
    return {
      angle: seed * Math.PI * 2,
      band: 0.78 + hash(index + 19) * 0.3,
      speed: 0.05 + hash(index + 7) * 0.05,
      size: 0.45 + hash(index + 3) * 1.35,
      alpha: 0.25 + hash(index + 11) * 0.75,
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
  return { verts, lines };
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
