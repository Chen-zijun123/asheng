import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { Dispatch, FormEvent, PointerEvent as ReactPointerEvent, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { AppSettings, FocusState, Todo, WeatherNow } from "../models";
import { transcribeUtterance } from "../voice/cloud";
import { startUtteranceRecorder, type UtteranceRecorder } from "../voice/recorder";
import { readVoiceSecretStatus, type VoiceSecretStatus } from "../voice/secrets";
import { publicVoiceError, speakText, stopSpeaking } from "../voice/speak";

type Message = { id: number; role: "assistant" | "user"; text: string };
type GestureStatus = "off" | "loading" | "ready" | "pinching" | "lost" | "unavailable";
type SpeechRecognitionEventLike = { results: ArrayLike<{ 0: { transcript: string } }> };
type SpeechRecognitionErrorLike = { error?: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const PANEL_WIDTH_PERCENT = 25;
const PANEL_HEIGHT_PERCENT = 27;

function landmarkDistance(a: NormalizedLandmark, b: NormalizedLandmark) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

export function AssistantView({ settings, setSettings, todos, focus, weatherNow, onToggleFocus }: {
  settings: AppSettings;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  todos: Todo[];
  focus: FocusState;
  weatherNow: WeatherNow | null;
  onToggleFocus: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([{ id: 1, role: "assistant", text: "系统已就绪。你可以问我今天的待办、天气，或让我开始专注。点击麦克风可以语音提问。" }]);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [mirror, setMirror] = useState(true);
  const [scan, setScan] = useState(true);
  const [assistantFullscreen, setAssistantFullscreen] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 50 });
  const [panelPosition, setPanelPosition] = useState({ x: 65, y: 28 });
  const [gestureStatus, setGestureStatus] = useState<GestureStatus>("off");
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraOverlayRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const utteranceRef = useRef<UtteranceRecorder | null>(null);
  const aliveRef = useRef(true);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const gestureFrameRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const lastDetectionAtRef = useRef(0);
  const pinchingRef = useRef(false);
  const gestureDraggingRef = useRef(false);
  const gestureOffsetRef = useRef({ x: 0, y: 0 });
  const gestureStatusRef = useRef<GestureStatus>("off");
  const mirrorRef = useRef(mirror);
  const panelPositionRef = useRef(panelPosition);
  const mouseDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const remaining = useMemo(() => todos.filter((todo) => !todo.completed), [todos]);

  useEffect(() => { mirrorRef.current = mirror; }, [mirror]);
  useEffect(() => { panelPositionRef.current = panelPosition; }, [panelPosition]);

  const updateGestureStatus = (next: GestureStatus) => {
    if (gestureStatusRef.current === next) return;
    gestureStatusRef.current = next;
    setGestureStatus(next);
  };

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false);
    updateGestureStatus("off");
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      recognitionRef.current?.stop();
      utteranceRef.current?.cancel();
      handLandmarkerRef.current?.close();
      if (gestureFrameRef.current !== null) window.cancelAnimationFrame(gestureFrameRef.current);
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [cameraOpen]);

  useEffect(() => {
    if (!assistantFullscreen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setAssistantFullscreen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [assistantFullscreen]);

  useEffect(() => {
    if (!cameraOpen) return;
    let disposed = false;
    updateGestureStatus("loading");
    const initialize = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: "/mediapipe/models/hand_landmarker.task" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: .55,
          minHandPresenceConfidence: .55,
          minTrackingConfidence: .5,
        });
        if (disposed) { landmarker.close(); return; }
        handLandmarkerRef.current = landmarker;
        updateGestureStatus("ready");

        const detect = (now: number) => {
          if (disposed) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current && now - lastDetectionAtRef.current > 55) {
            lastVideoTimeRef.current = video.currentTime;
            lastDetectionAtRef.current = now;
            try {
              const result = landmarker.detectForVideo(video, now);
              const hand = result.landmarks[0];
              if (hand) {
                const thumb = hand[4];
                const index = hand[8];
                const rawX = (thumb.x + index.x) / 2;
                const x = Math.max(0, Math.min(100, (mirrorRef.current ? 1 - rawX : rawX) * 100));
                const y = Math.max(0, Math.min(100, (thumb.y + index.y) / 2 * 100));
                const pinching = landmarkDistance(thumb, index) < .065;
                setPointer({ x: Math.round(x), y: Math.round(y) });

                if (pinching && !pinchingRef.current) {
                  const panel = panelPositionRef.current;
                  const hitPanel = x >= panel.x - 2 && x <= panel.x + PANEL_WIDTH_PERCENT + 2 && y >= panel.y - 3 && y <= panel.y + PANEL_HEIGHT_PERCENT + 3;
                  if (hitPanel) {
                    gestureDraggingRef.current = true;
                    gestureOffsetRef.current = { x: x - panel.x, y: y - panel.y };
                  }
                }
                if (pinching && gestureDraggingRef.current) {
                  const next = {
                    x: Math.max(3, Math.min(100 - PANEL_WIDTH_PERCENT - 3, x - gestureOffsetRef.current.x)),
                    y: Math.max(13, Math.min(100 - PANEL_HEIGHT_PERCENT - 7, y - gestureOffsetRef.current.y)),
                  };
                  panelPositionRef.current = next;
                  setPanelPosition(next);
                  updateGestureStatus("pinching");
                } else if (pinching) {
                  updateGestureStatus("pinching");
                } else {
                  gestureDraggingRef.current = false;
                  updateGestureStatus("ready");
                }
                pinchingRef.current = pinching;
              } else {
                pinchingRef.current = false;
                gestureDraggingRef.current = false;
                updateGestureStatus("lost");
              }
            } catch {
              updateGestureStatus("unavailable");
            }
          }
          gestureFrameRef.current = window.requestAnimationFrame(detect);
        };
        gestureFrameRef.current = window.requestAnimationFrame(detect);
      } catch {
        updateGestureStatus("unavailable");
      }
    };
    void initialize();
    return () => {
      disposed = true;
      if (gestureFrameRef.current !== null) window.cancelAnimationFrame(gestureFrameRef.current);
      gestureFrameRef.current = null;
      handLandmarkerRef.current?.close();
      handLandmarkerRef.current = null;
      pinchingRef.current = false;
      gestureDraggingRef.current = false;
    };
  }, [cameraOpen]);

  const speak = (text: string) => {
    void speakText(text, settings.voice, {
      onStart: () => { if (aliveRef.current) setSpeaking(true); },
      onEnd: () => { if (aliveRef.current) setSpeaking(false); },
      onNotice: (message) => { if (aliveRef.current) setVoiceHint(message); },
    });
  };

  const respond = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    let answer = "这是本地助手原型。目前我能读取阿笙里的待办、专注状态与实时天气；接入模型 API 后，就能继续处理更开放的问题。";
    if (/天气|温度/.test(text)) answer = weatherNow ? `${weatherNow.label}现在${weatherNow.condition}，${Math.round(weatherNow.temperature)}度，体感${Math.round(weatherNow.apparentTemperature)}度，湿度${weatherNow.humidity}%。` : "天气还没有连接。你可以先在设置里开启实时天气并选择位置。";
    else if (/待办|今天|任务/.test(text)) answer = remaining.length ? `今天还有 ${remaining.length} 项待办。优先看这几项：${remaining.slice(0, 3).map((todo) => todo.title).join("、")}。` : "今天的待办已经全部完成，可以安心休息一下。";
    else if (/专注|番茄|计时/.test(text)) answer = focus.running ? `专注计时正在进行。当前阶段是${focus.mode === "focus" ? "专注" : "休息"}。` : "我已经为你准备好专注计时，点击下方“开始专注”即可开始。";
    else if (/你好|在吗|hello/i.test(text)) answer = `我在。${settings.assistantName}已就绪，今天也会安静地协助你。`;
    setMessages((current) => [...current, { id: Date.now(), role: "user", text }, { id: Date.now() + 1, role: "assistant", text: answer }]);
    setInput("");
    speak(answer);
  };

  const submit = (event: FormEvent) => { event.preventDefault(); respond(input); };

  const sayAssistant = (answer: string) => {
    setMessages((current) => [...current, { id: Date.now(), role: "assistant", text: answer }]);
    void speakText(answer, { ...settings.voice, engine: "system" }, {
      onStart: () => { if (aliveRef.current) setSpeaking(true); },
      onEnd: () => { if (aliveRef.current) setSpeaking(false); },
      onNotice: (message) => { if (aliveRef.current) setVoiceHint(message); },
    });
  };

  const startSystemListen = () => {
    const speechWindow = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      sayAssistant("当前系统没有提供语音识别能力，你仍然可以使用文字输入和语音播报。");
      return;
    }
    const recognition = new Constructor();
    recognitionRef.current = recognition;
    recognition.lang = "zh-CN";
    recognition.interimResults = false;
    recognition.continuous = false;
    let reported = false;
    const reportFailure = (text: string) => {
      if (reported) return;
      reported = true;
      setListening(false);
      sayAssistant(text);
    };
    recognition.onresult = (event) => respond(event.results[0]?.[0]?.transcript ?? "");
    recognition.onend = () => setListening(false);
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === "aborted") return;
      reportFailure(event.error === "no-speech" ? "没有听清，请靠近麦克风再试一次。" : "系统语音识别没有开始。你可以继续打字；配置云端密钥后，麦克风会改用云端识别。");
    };
    try {
      setListening(true);
      recognition.start();
    } catch {
      reportFailure("系统语音识别没有开始。你可以继续打字；配置云端密钥后，麦克风会改用云端识别。");
    }
  };

  const startCloudListen = async () => {
    let status: VoiceSecretStatus;
    try {
      status = await readVoiceSecretStatus();
    } catch (error) {
      if (!aliveRef.current) return;
      setVoiceHint(`无法读取本机语音配置，已改用系统语音。${publicVoiceError(error)}`);
      startSystemListen();
      return;
    }
    if (!aliveRef.current) return;
    if (!status.configured) {
      setVoiceHint("未配置云端密钥，已改用系统语音。");
      startSystemListen();
      return;
    }
    const utterance = startUtteranceRecorder();
    utteranceRef.current = utterance;
    setListening(true);
    setVoiceHint("");
    try {
      const blob = await utterance.result;
      if (!aliveRef.current) return;
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      setListening(false);
      if (blob.size < 400) return;
      setRecognizing(true);
      const text = await transcribeUtterance(blob);
      if (!aliveRef.current) return;
      setRecognizing(false);
      respond(text);
    } catch (error) {
      if (!aliveRef.current) return;
      setListening(false);
      setRecognizing(false);
      const message = publicVoiceError(error);
      if (!message || message.includes("已取消")) return;
      const answer = message.includes("没有听清") || message.includes("麦克风") ? message : `语音识别没有完成。${message}`;
      sayAssistant(answer);
    }
  };

  const startListening = () => {
    if (recognizing) return;
    if (listening) {
      utteranceRef.current?.stop();
      recognitionRef.current?.stop();
      return;
    }
    if (settings.voice.engine === "dashscope") {
      void startCloudListen();
      return;
    }
    startSystemListen();
  };

  const openCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("当前环境不支持摄像头访问。请在桌面版中使用此功能。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError("摄像头没有开启。请检查系统权限，或确认摄像头没有被其他程序占用。");
    }
  };

  const movePanelFromMouse = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = mouseDragRef.current;
    const overlay = cameraOverlayRef.current?.getBoundingClientRect();
    if (!drag || !overlay || drag.pointerId !== event.pointerId) return;
    const next = {
      x: Math.max(3, Math.min(100 - PANEL_WIDTH_PERCENT - 3, (event.clientX - overlay.left - drag.offsetX) / overlay.width * 100)),
      y: Math.max(13, Math.min(100 - PANEL_HEIGHT_PERCENT - 7, (event.clientY - overlay.top - drag.offsetY) / overlay.height * 100)),
    };
    panelPositionRef.current = next;
    setPanelPosition(next);
  };

  const gestureLabel = gestureStatus === "loading" ? "正在载入手势模型" : gestureStatus === "pinching" ? (gestureDraggingRef.current ? "已捏住面板 · 移动手指拖动" : "检测到捏合 · 请捏住面板") : gestureStatus === "ready" ? "手势就绪 · 拇指与食指捏住面板" : gestureStatus === "lost" ? "把一只手放进画面" : gestureStatus === "unavailable" ? "手势不可用 · 可改用鼠标拖动" : "手势未开启";

  return <div className={`assistant-page panel ${assistantFullscreen ? "assistant-fullscreen" : ""}`}>
    <section className="assistant-core">
      <header className="assistant-identity"><div><span className="eyebrow">LOCAL INTELLIGENCE / PROTOTYPE</span><input aria-label="助手名称" maxLength={16} value={settings.assistantName} onChange={(event) => setSettings((current) => ({ ...current, assistantName: event.target.value.slice(0, 16) }))} onBlur={() => setSettings((current) => ({ ...current, assistantName: current.assistantName.trim() || "贾维斯" }))} /></div><div className="assistant-identity-actions"><span className="assistant-local-badge"><i />{settings.voice.engine === "dashscope" ? "云端语音" : "系统语音"}</span><button title={assistantFullscreen ? "退出全屏" : "智能助手全屏"} onClick={() => setAssistantFullscreen(!assistantFullscreen)}><Icon name={assistantFullscreen ? "close" : "fullscreen"} size={16} /></button></div></header>
      <div className={`assistant-orb-stage ${listening ? "listening" : ""} ${recognizing ? "recognizing" : ""} ${speaking ? "speaking" : ""}`}>
        <div className="assistant-light-core" aria-hidden="true"><i className="light-orbit orbit-a" /><i className="light-orbit orbit-b" /><i className="light-orbit orbit-c" /><span className="light-ribbon ribbon-a" /><span className="light-ribbon ribbon-b" /><b><i /></b></div>
        <div className="assistant-wave">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{ "--bar": index } as React.CSSProperties} />)}</div>
        <small>{listening ? "LISTENING" : recognizing ? "TRANSCRIBING" : speaking ? "RESPONDING" : "SYSTEM READY"}</small>
      </div>
      <div className="assistant-quick-actions"><button onClick={onToggleFocus}><Icon name={focus.running ? "pause" : "timer"} size={15} />{focus.running ? "暂停专注" : "开始专注"}</button><button onClick={() => respond("今天的待办")}><Icon name="check" size={15} />今日概览</button><button onClick={() => void openCamera()}><Icon name="fullscreen" size={15} />视觉界面</button></div>
      {cameraError && <p className="assistant-camera-error">{cameraError}</p>}
    </section>
    <section className="assistant-console">
      <header><div><span>CONVERSATION</span><strong>与 {settings.assistantName} 对话</strong></div><button title="清空对话" onClick={() => setMessages([])}><Icon name="trash" size={14} /></button></header>
      <div className="assistant-messages">{messages.map((message) => <article className={message.role} key={message.id}><small>{message.role === "assistant" ? settings.assistantName : "我"}</small><p>{message.text}</p></article>)}</div>
      <form onSubmit={submit}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder={`问${settings.assistantName}关于今天的安排…`} /><button type="button" className={listening ? "active" : ""} disabled={recognizing} title={listening ? "结束并识别" : "语音提问"} onClick={startListening}><Icon name="volume" size={16} /></button><button type="submit" title="发送"><Icon name="chevron" size={16} /></button></form>
      <footer className="voice-footnote"><span>点击麦克风后才会录音。云端语音需要本机密钥，没有密钥时使用系统语音。</span>{voiceHint && <em>{voiceHint}</em>}</footer>
    </section>
    {cameraOpen && <div ref={cameraOverlayRef} className="assistant-camera-overlay" onPointerMove={(event) => { if (gestureStatus === "ready" || gestureStatus === "pinching") return; const rect = event.currentTarget.getBoundingClientRect(); setPointer({ x: Math.round((event.clientX - rect.left) / rect.width * 100), y: Math.round((event.clientY - rect.top) / rect.height * 100) }); }}>
      <video ref={videoRef} muted playsInline className={mirror ? "mirror" : ""} />
      <div className={`assistant-hud ${scan ? "scanning" : ""} gesture-${gestureStatus}`}><i className="hud-grid" /><i className="hud-scanline" /><span className="hud-reticle" style={{ left: `${pointer.x}%`, top: `${pointer.y}%` }} /><div className="hud-top"><span>ASHENG VISION / LOCAL</span><strong>CAMERA ONLINE</strong><button onClick={closeCamera}><Icon name="close" size={18} /></button></div>
        <aside className="hud-gesture-panel" style={{ left: `${panelPosition.x}%`, top: `${panelPosition.y}%` }} onPointerDown={(event) => { event.stopPropagation(); const overlay = cameraOverlayRef.current?.getBoundingClientRect(); const panel = event.currentTarget.getBoundingClientRect(); if (!overlay) return; mouseDragRef.current = { pointerId: event.pointerId, offsetX: event.clientX - panel.left, offsetY: event.clientY - panel.top }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={movePanelFromMouse} onPointerUp={(event) => { mouseDragRef.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { mouseDragRef.current = null; }}>
          <div><small>INTERACTIVE MODULE</small><i /></div><strong>今日控制面板</strong><span>{remaining.length} 项待办仍在进行</span><span>{weatherNow ? `${weatherNow.condition} · ${Math.round(weatherNow.temperature)}°` : "天气链路待连接"}</span><span>{focus.running ? "专注计时运行中" : "专注计时待命"}</span><b>{gestureLabel}</b>
        </aside>
        <div className="hud-side-metrics"><span>HAND LINK</span><strong>{gestureStatus === "pinching" ? "PINCH" : gestureStatus === "ready" ? "READY" : "SEARCH"}</strong><i /><small>X {pointer.x.toString().padStart(3, "0")} / Y {pointer.y.toString().padStart(3, "0")}</small></div>
        <div className="hud-bottom"><button className={scan ? "active" : ""} onClick={() => setScan(!scan)}>扫描线</button><button className={mirror ? "active" : ""} onClick={() => setMirror(!mirror)}>镜像</button><span>{gestureLabel}</span></div>
      </div>
    </div>}
  </div>;
}
