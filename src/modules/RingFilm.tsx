import { useEffect, useRef } from "react";

const CLIP = "/assistant/asheng-ring-pingpong.mp4";
const IDLE_TIME = 0.4;
const PLATE = 30;
const SOLID = 78;

function liftPlate(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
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
    const peak = Math.max(pixels[index], pixels[index + 1], pixels[index + 2]);
    pixels[index + 3] = peak <= PLATE ? 0 : peak >= SOLID ? 255 : ((peak - PLATE) * 255) / (SOLID - PLATE);
  }
  context.putImageData(frame, 0, 0);
}

export function RingFilm({ playing, level }: { playing: boolean; level: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loud = Math.max(0, Math.min(1, level));

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    let frame = 0;
    let alive = true;
    const paint = () => {
      if (!alive) return;
      liftPlate(video, canvas);
    };
    const watch = () => {
      paint();
      if (!playing || video.paused) return;
      frame = window.requestAnimationFrame(watch);
    };
    video.addEventListener("seeked", paint);
    video.addEventListener("loadeddata", paint);
    if (playing) {
      void video.play().then(() => { if (alive) frame = window.requestAnimationFrame(watch); }).catch(() => undefined);
    } else {
      video.pause();
      if (video.readyState >= 1 && Math.abs(video.currentTime - IDLE_TIME) > 0.04) video.currentTime = IDLE_TIME;
      else paint();
    }
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      video.removeEventListener("seeked", paint);
      video.removeEventListener("loadeddata", paint);
    };
  }, [playing]);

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
