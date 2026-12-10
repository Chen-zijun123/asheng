export type UtteranceRecorder = {
  stop: () => void;
  cancel: () => void;
  result: Promise<Blob>;
};

const CANCELLED = "已取消录音";

export function startUtteranceRecorder(options?: { maxMs?: number; silenceMs?: number; endOnSilence?: boolean; onLevel?: (level: number) => void }): UtteranceRecorder {
  const maxMs = options?.maxMs ?? 20_000;
  const silenceMs = options?.silenceMs ?? 1_100;
  const endOnSilence = options?.endOnSilence ?? true;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let discard: Error | null = null;
  let settled = false;
  let resolveResult: (blob: Blob) => void = () => undefined;
  let rejectResult: (error: Error) => void = () => undefined;
  const result = new Promise<Blob>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  const fail = (error: Error) => {
    if (settled) return;
    settled = true;
    stream?.getTracks().forEach((track) => track.stop());
    rejectResult(error);
  };
  const succeed = (blob: Blob) => {
    if (settled) return;
    settled = true;
    stream?.getTracks().forEach((track) => track.stop());
    resolveResult(blob);
  };

  void (async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      fail(new Error("当前环境不能使用麦克风"));
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch {
      fail(new Error("麦克风没有打开。请检查系统权限后重试。"));
      return;
    }
    if (discard || settled) {
      stream.getTracks().forEach((track) => track.stop());
      if (!settled) fail(discard ?? new Error(CANCELLED));
      return;
    }
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((item) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(item)) ?? "";
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const activeRecorder = recorder;
    activeRecorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    activeRecorder.onstop = () => {
      if (discard) fail(discard);
      else succeed(new Blob(chunks, { type: activeRecorder.mimeType || mimeType || "audio/webm" }));
    };
    const audioContext = new AudioContext();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const startedAt = performance.now();
    let speechAt = 0;
    let quietAt = 0;
    const timer = window.setInterval(() => {
      if (settled || activeRecorder.state === "inactive") {
        window.clearInterval(timer);
        source.disconnect();
        void audioContext.close();
        return;
      }
      const now = performance.now();
      if (now - startedAt >= maxMs) {
        activeRecorder.stop();
        return;
      }
      analyser.getByteTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) {
        const centered = (sample - 128) / 128;
        energy += centered * centered;
      }
      const rms = Math.sqrt(energy / samples.length);
      options?.onLevel?.(Math.max(0, Math.min(1, rms / 0.12)));
      if (!endOnSilence) return;
      if (rms > 0.025) {
        speechAt = speechAt || now;
        quietAt = 0;
      } else if (speechAt) {
        quietAt = quietAt || now;
        if (now - quietAt >= silenceMs && now - speechAt > 400) activeRecorder.stop();
      } else if (now - startedAt >= 8_000) {
        discard = new Error("没有听清，请靠近麦克风再试一次。");
        activeRecorder.stop();
      }
    }, 120);
    if (settled) return;
    activeRecorder.start(200);
  })().catch((error: unknown) => {
    fail(error instanceof Error ? error : new Error("无法开始录音"));
  });

  return {
    stop: () => {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      else if (!recorder && !settled) {
        discard = new Error(CANCELLED);
        if (stream) fail(discard);
      }
    },
    cancel: () => {
      discard = new Error(CANCELLED);
      if (recorder && recorder.state !== "inactive") recorder.stop();
      else fail(discard);
    },
    result,
  };
}
