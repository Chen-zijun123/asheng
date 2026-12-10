import { useEffect, useRef, useState } from "react";

const FRAME_COUNT = 38;
const CLIP_SECONDS = 1.233333;
const IDLE_INDEX = 12;
const PLATE = 30;
const SOLID = 78;
const LIGHT_HUE = 105;
const HUE_DEGREES = LIGHT_HUE * 2;
const HUE_SECTOR = Math.floor(HUE_DEGREES / 60) % 6;
const HUE_MIX = 1 - Math.abs((HUE_DEGREES / 60) % 2 - 1);

function recolorBlue(red: number, green: number, blue: number) {
  const peak = Math.max(red, green, blue);
  const floor = Math.min(red, green, blue);
  const chroma = peak - floor;
  const mix = chroma * HUE_MIX;
  if (HUE_SECTOR === 3) return [floor, mix + floor, chroma + floor];
  return [red, green, blue];
}

function treat(source: ImageData, light: boolean) {
  const copy = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
  const pixels = copy.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const peak = Math.max(red, green, blue);
    if (!light) {
      pixels[index + 3] = peak <= PLATE ? 0 : peak >= SOLID ? 255 : ((peak - PLATE) * 255) / (SOLID - PLATE);
      continue;
    }
    const coverage = Math.min(255, Math.max(0, (peak - 55) * 3.2));
    const chroma = Math.min(1, Math.max(0, (Math.max(green, blue) - red - 5) / 25));
    pixels[index + 3] = coverage * chroma;
    if (pixels[index + 3] === 0) continue;
    const [nextRed, nextGreen, nextBlue] = recolorBlue(red, green, blue);
    pixels[index] = nextRed;
    pixels[index + 1] = nextGreen;
    pixels[index + 2] = nextBlue;
  }
  return copy;
}

function themeIsLight() {
  return document.documentElement.dataset.theme === "light";
}

function loadFrame(index: number) {
  const image = new Image();
  image.src = `/assistant/ring-frames/${String(index).padStart(2, "0")}.png`;
  return image.decode().then(() => image);
}

export function RingFilm({ playing, level }: { playing: boolean; level: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef(themeIsLight());
  const framesRef = useRef<{ dark: ImageData[]; light: ImageData[] } | null>(null);
  const indexRef = useRef(IDLE_INDEX);
  const rateRef = useRef(0.8);
  const paintRef = useRef<() => void>(() => undefined);
  const [ready, setReady] = useState(false);
  const loud = Math.max(0, Math.min(1, level));
  rateRef.current = 0.8 + loud * 0.9;

  useEffect(() => {
    let alive = true;
    void Promise.all(Array.from({ length: FRAME_COUNT }, (_, index) => loadFrame(index))).then((images) => {
      if (!alive) return;
      const scratch = document.createElement("canvas");
      scratch.width = images[0].naturalWidth;
      scratch.height = images[0].naturalHeight;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      const dark: ImageData[] = [];
      const light: ImageData[] = [];
      for (const image of images) {
        context.drawImage(image, 0, 0);
        const source = context.getImageData(0, 0, scratch.width, scratch.height);
        dark.push(treat(source, false));
        light.push(treat(source, true));
      }
      framesRef.current = { dark, light };
      setReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) return;
    let frame = 0;
    let alive = true;
    let mediaTime = (IDLE_INDEX + 0.5) * (CLIP_SECONDS / FRAME_COUNT);
    let lastTick = performance.now();
    const draw = (index: number) => {
      const pack = framesRef.current;
      if (!pack) return;
      const bitmap = (lightRef.current ? pack.light : pack.dark)[index];
      if (!bitmap) return;
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
      }
      canvas.getContext("2d")?.putImageData(bitmap, 0, 0);
      indexRef.current = index;
    };
    const paint = () => draw(indexRef.current);
    paintRef.current = paint;
    draw(playing ? indexRef.current : IDLE_INDEX);
    if (!playing) return () => {
      alive = false;
      if (paintRef.current === paint) paintRef.current = () => undefined;
    };
    const watch = () => {
      if (!alive) return;
      frame = window.requestAnimationFrame(watch);
      const now = performance.now();
      const step = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      mediaTime = (mediaTime + step * rateRef.current) % CLIP_SECONDS;
      const index = Math.min(FRAME_COUNT - 1, Math.floor((mediaTime / CLIP_SECONDS) * FRAME_COUNT));
      if (index !== indexRef.current) draw(index);
    };
    frame = window.requestAnimationFrame(watch);
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      if (paintRef.current === paint) paintRef.current = () => undefined;
    };
  }, [playing, ready]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      lightRef.current = themeIsLight();
      paintRef.current();
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return <canvas
    ref={canvasRef}
    className="ring-film"
    aria-hidden="true"
    style={playing ? { filter: `brightness(${(0.9 + loud * 0.6).toFixed(3)})` } : undefined}
  />;
}
