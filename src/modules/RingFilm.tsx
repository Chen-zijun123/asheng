import { useEffect, useRef } from "react";

const CLIP = "/assistant/asheng-ring-pingpong.mp4";
const IDLE_TIME = 0.4;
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

function paintFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement, light: boolean) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || video.readyState < 2) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.drawImage(video, 0, 0, width, height);
  const frame = context.getImageData(0, 0, width, height);
  const pixels = frame.data;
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
  context.putImageData(frame, 0, 0);
}

function themeIsLight() {
  return document.documentElement.dataset.theme === "light";
}

export function RingFilm({ playing, level }: { playing: boolean; level: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef(themeIsLight());
  const paintRef = useRef<() => void>(() => undefined);
  const loud = Math.max(0, Math.min(1, level));

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    let frame = 0;
    let alive = true;
    let mediaTime = Number.isFinite(video.currentTime) ? video.currentTime : IDLE_TIME;
    let lastTick = performance.now();
    let lastSeek = 0;
    const paint = () => {
      if (!alive) return;
      paintFrame(video, canvas, lightRef.current);
    };
    paintRef.current = paint;
    const watch = () => {
      if (!alive) return;
      frame = window.requestAnimationFrame(watch);
      const now = performance.now();
      const step = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1.233;
      mediaTime = (mediaTime + step * (video.playbackRate || 1)) % duration;
      if (video.seeking || now - lastSeek < 32 || Math.abs(video.currentTime - mediaTime) < 0.015) return;
      lastSeek = now;
      video.currentTime = mediaTime;
    };
    video.addEventListener("seeked", paint);
    video.addEventListener("loadeddata", paint);
    video.pause();
    if (playing) frame = window.requestAnimationFrame(watch);
    else if (video.readyState >= 1 && Math.abs(video.currentTime - IDLE_TIME) > 0.04) video.currentTime = IDLE_TIME;
    else paint();
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      if (paintRef.current === paint) paintRef.current = () => undefined;
      video.removeEventListener("seeked", paint);
      video.removeEventListener("loadeddata", paint);
    };
  }, [playing]);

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

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing) return;
    video.playbackRate = 0.8 + loud * 0.9;
  }, [playing, loud]);

  return <>
    <video ref={videoRef} className="ring-film-source" src={CLIP} muted loop playsInline preload="auto" />
    <canvas
      ref={canvasRef}
      className="ring-film"
      aria-hidden="true"
      style={playing ? { filter: `brightness(${(0.9 + loud * 0.6).toFixed(3)})` } : undefined}
    />
  </>;
}
