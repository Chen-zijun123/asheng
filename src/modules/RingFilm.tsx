import { useEffect, useRef } from "react";

const CLIP = "/assistant/asheng-ring-pingpong.mp4";
const IDLE_TIME = 0.4;

export function RingFilm({ playing, level }: { playing: boolean; level: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const loud = Math.max(0, Math.min(1, level));

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      void video.play().catch(() => undefined);
      return;
    }
    video.pause();
    const park = () => {
      if (Math.abs(video.currentTime - IDLE_TIME) > 0.04) video.currentTime = IDLE_TIME;
    };
    if (video.readyState >= 1) park();
    else video.addEventListener("loadeddata", park, { once: true });
  }, [playing]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing) return;
    video.playbackRate = 0.8 + loud * 0.9;
  }, [playing, loud]);

  return <video
    ref={videoRef}
    className="ring-film"
    src={CLIP}
    muted
    loop
    playsInline
    preload="auto"
    style={playing ? { filter: `brightness(${(0.9 + loud * 0.6).toFixed(3)})` } : undefined}
  />;
}
