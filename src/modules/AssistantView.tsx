import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { Dispatch, FormEvent, PointerEvent as ReactPointerEvent, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { AppSettings, FocusState, Todo, WeatherNow } from "../models";
import { chatFailureText, completeChat } from "../assistant/chat";
import { localAssistantAnswer } from "../assistant/localReply";
import { transcribeUtterance } from "../voice/cloud";
import { startUtteranceRecorder, type UtteranceRecorder } from "../voice/recorder";
import { readVoiceSecretStatus, type VoiceSecretStatus } from "../voice/secrets";
import { publicVoiceError, speakText, stopSpeaking } from "../voice/speak";

type Message = { id: number; role: "assistant" | "user"; text: string };
type GestureStatus = "off" | "loading" | "ready" | "pinching" | "lost" | "unavailable";
type SpeechRecognitionResultLike = { isFinal: boolean; 0?: { transcript: string } };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechRecognitionResultLike> };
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
  const [messages, setMessages] = useState<Message[]>([{ id: 1, role: "assistant", text: "系统已就绪。待办、天气和专注我直接看本机数据；其他问题会交给对话模型。点击麦克风可以语音提问。" }]);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [sessionOn, setSessionOn] = useState(false);
  const [liveCaption, setLiveCaption] = useState("");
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
  const messagesRef = useRef(messages);
  const thinkingRef = useRef(false);
  const speakingRef = useRef(false);
  const listeningRef = useRef(false);
  const sessionRef = useRef(false);
  const handoffRef = useRef(false);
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

  useEffect(() => { messagesRef.current = messages; }, [messages]);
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
      sessionRef.current = false;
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

  const resumeSession = () => {
    window.setTimeout(() => {
      if (!sessionRef.current || !aliveRef.current || thinkingRef.current || speakingRef.current || listeningRef.current) return;
      void listenTurn();
    }, 0);
  };

  const speak = (text: string) => {
    speakingRef.current = true;
    void speakText(text, settings.voice, {
      onStart: () => {
        if (!aliveRef.current) return;
        setSpeaking(true);
        setLiveCaption("");
      },
      onEnd: () => {
        speakingRef.current = false;
        if (!aliveRef.current) return;
        setSpeaking(false);
        resumeSession();
      },
      onNotice: (message) => { if (aliveRef.current) setVoiceHint(message); },
    });
  };

  const appendExchange = (text: string, answer: string) => {
    const userMessage: Message = { id: Date.now(), role: "user", text };
    const assistantMessage: Message = { id: Date.now() + 1, role: "assistant", text: answer };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    return [...messagesRef.current, userMessage, assistantMessage];
  };

  const respond = (raw: string) => {
    const text = raw.trim();
    if (!text || thinkingRef.current) return;
    const local = localAssistantAnswer(text, {
      assistantName: settings.assistantName,
      remainingTitles: remaining.map((todo) => todo.title),
      weather: weatherNow,
      focusRunning: focus.running,
      focusMode: focus.mode,
    });
    setInput("");
    if (local) {
      appendExchange(text, local);
      speak(local);
      return;
    }
    const userMessage: Message = { id: Date.now(), role: "user", text };
    setMessages((current) => [...current, userMessage]);
    thinkingRef.current = true;
    setThinking(true);
    setVoiceHint("正在组织回答…");
    const turns = [...messagesRef.current, userMessage].map((message) => ({ role: message.role, text: message.text }));
    void completeChat(turns, settings.assistantName).then((answer) => {
      if (!aliveRef.current) return;
      setMessages((current) => [...current, { id: Date.now() + 1, role: "assistant", text: answer }]);
      setVoiceHint("");
      speak(answer);
    }).catch((error: unknown) => {
      if (!aliveRef.current) return;
      const answer = chatFailureText(error);
      setMessages((current) => [...current, { id: Date.now() + 1, role: "assistant", text: answer }]);
      speak(answer);
    }).finally(() => {
      thinkingRef.current = false;
      if (aliveRef.current) setThinking(false);
    });
  };

  const sayAssistant = (answer: string) => {
    setMessages((current) => [...current, { id: Date.now(), role: "assistant", text: answer }]);
    void speakText(answer, { ...settings.voice, engine: "system" }, {
      onStart: () => { if (aliveRef.current) setSpeaking(true); },
      onEnd: () => { if (aliveRef.current) setSpeaking(false); },
      onNotice: (message) => { if (aliveRef.current) setVoiceHint(message); },
    });
  };

  const finishSession = () => {
    sessionRef.current = false;
    setSessionOn(false);
    setLiveCaption("");
    utteranceRef.current?.cancel();
    recognitionRef.current?.stop();
    stopSpeaking();
    speakingRef.current = false;
    listeningRef.current = false;
    setListening(false);
    setSpeaking(false);
  };

  const captureSystemUtterance = () => new Promise<"answered" | "retry" | "stop">((resolve) => {
    const speechWindow = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      finishSession();
      sayAssistant("当前系统没有提供语音识别。请在设置里保存语音密钥后，用云端识别进行连续会话。");
      resolve("stop");
      return;
    }
    let settled = false;
    const finish = (result: "answered" | "retry" | "stop") => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const recognition = new Constructor();
    recognitionRef.current = recognition;
    recognition.interimResults = true;
    recognition.continuous = false;
    let latest = "";
    recognition.onresult = (event) => {
      if (settled || handoffRef.current) return;
      let text = "";
      let finalText = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index]?.[0]?.transcript ?? "";
        text += piece;
        if (event.results[index]?.isFinal) finalText += piece;
      }
      latest = text.trim();
      if (aliveRef.current) setLiveCaption(latest);
      if (!finalText.trim()) return;
      respond(finalText.trim());
      finish("answered");
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted" || handoffRef.current) finish("stop");
      else if (event.error === "no-speech") finish("retry");
      else {
        finishSession();
        sayAssistant("系统语音识别没有开始。连续会话需要云端语音密钥。");
        finish("stop");
      }
    };
    recognition.onend = () => {
      if (settled || handoffRef.current) finish("stop");
      else if (latest) {
        respond(latest);
        finish("answered");
      } else finish("retry");
    };
    try {
      recognition.start();
    } catch {
      finishSession();
      sayAssistant("系统语音识别没有开始。连续会话需要云端语音密钥。");
      finish("stop");
    }
  });

  const captureCloudUtterance = async (): Promise<"answered" | "retry" | "stop"> => {
    const utterance = startUtteranceRecorder();
    utteranceRef.current = utterance;
    try {
      const blob = await utterance.result;
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      if (!aliveRef.current || !sessionRef.current || handoffRef.current) return "stop";
      if (blob.size < 400) return "retry";
      setRecognizing(true);
      const text = await transcribeUtterance(blob);
      if (aliveRef.current) setRecognizing(false);
      if (!aliveRef.current || !sessionRef.current || handoffRef.current) return "stop";
      if (!text.trim()) return "retry";
      setLiveCaption(text.trim());
      respond(text.trim());
      return "answered";
    } catch (error) {
      if (aliveRef.current) setRecognizing(false);
      const message = publicVoiceError(error);
      if (!sessionRef.current || handoffRef.current || message.includes("已取消")) return "stop";
      if (message.includes("没有听清")) return "retry";
      finishSession();
      sayAssistant(message.includes("麦克风") ? message : `语音识别没有完成。${message}`);
      return "stop";
    }
  };

  const listenTurn = async () => {
    if (!sessionRef.current || !aliveRef.current || thinkingRef.current || speakingRef.current || listeningRef.current) return;
    listeningRef.current = true;
    setListening(true);
    setLiveCaption("");
    let outcome: "answered" | "retry" | "stop" = "stop";
    try {
      if (settings.voice.engine === "dashscope") {
        let status: VoiceSecretStatus;
        try {
          status = await readVoiceSecretStatus();
        } catch (error) {
          if (aliveRef.current) setVoiceHint(`无法读取语音密钥，已改用系统识别。${publicVoiceError(error)}`);
          outcome = await captureSystemUtterance();
          return;
        }
        if (!sessionRef.current || !aliveRef.current) return;
        if (!status.configured && aliveRef.current) setVoiceHint("未配置语音密钥，这一轮使用系统识别。");
        outcome = status.configured ? await captureCloudUtterance() : await captureSystemUtterance();
      } else {
        outcome = await captureSystemUtterance();
      }
    } finally {
      listeningRef.current = false;
      handoffRef.current = false;
      if (aliveRef.current) setListening(false);
    }
    if (outcome === "retry") window.setTimeout(() => resumeSession(), 250);
  };

  const beginSession = () => {
    if (sessionRef.current || thinkingRef.current) return;
    handoffRef.current = false;
    sessionRef.current = true;
    setSessionOn(true);
    void listenTurn();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (listeningRef.current) {
      handoffRef.current = true;
      utteranceRef.current?.cancel();
      recognitionRef.current?.stop();
    }
    respond(input);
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
      <div className={`assistant-orb-stage ${listening ? "listening" : ""} ${recognizing ? "recognizing" : ""} ${thinking ? "thinking" : ""} ${speaking ? "speaking" : ""}`}>
        <div className="assistant-light-core" aria-hidden="true"><i className="light-orbit orbit-a" /><i className="light-orbit orbit-b" /><i className="light-orbit orbit-c" /><span className="light-ribbon ribbon-a" /><span className="light-ribbon ribbon-b" /><b><i /></b></div>
        <div className="assistant-wave">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{ "--bar": index } as React.CSSProperties} />)}</div>
        <small>{listening ? "LISTENING" : recognizing ? "TRANSCRIBING" : thinking ? "THINKING" : speaking ? "RESPONDING" : "SYSTEM READY"}{sessionOn ? " 会话" : ""}</small>
        <button type="button" className={`session-toggle ${sessionOn ? "active" : ""}`} onClick={() => sessionOn ? finishSession() : beginSession()}>{sessionOn ? "会话进行中 - 点击结束" : "开始语音会话"}</button>
        {liveCaption && !speaking && <p className="assistant-live-caption">{liveCaption}</p>}
      </div>
      <div className="assistant-quick-actions"><button onClick={onToggleFocus}><Icon name={focus.running ? "pause" : "timer"} size={15} />{focus.running ? "暂停专注" : "开始专注"}</button><button onClick={() => respond("今天的待办")}><Icon name="check" size={15} />今日概览</button><button onClick={() => void openCamera()}><Icon name="fullscreen" size={15} />视觉界面</button></div>
      {cameraError && <p className="assistant-camera-error">{cameraError}</p>}
    </section>
    <section className="assistant-console">
      <header><div><span>CONVERSATION</span><strong>与 {settings.assistantName} 对话</strong></div><button title="清空对话" onClick={() => setMessages([])}><Icon name="trash" size={14} /></button></header>
      <div className="assistant-messages">{messages.map((message) => <article className={message.role} key={message.id}><small>{message.role === "assistant" ? settings.assistantName : "我"}</small><p>{message.text}</p></article>)}</div>
      <form onSubmit={submit}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder={`问${settings.assistantName}，或说说今天的安排…`} disabled={thinking} /><button type="button" className={sessionOn ? "active" : ""} disabled={recognizing || thinking} title={sessionOn ? "结束语音会话" : "开始语音会话"} onClick={() => sessionOn ? finishSession() : beginSession()}><Icon name="volume" size={16} /></button><button type="submit" title="发送" disabled={thinking}><Icon name="chevron" size={16} /></button></form>
      <footer className="voice-footnote"><span>点一次「开始语音会话」，说完会自动再听，直到你点击结束。语音和对话密钥仍然分开。</span>{voiceHint && <em>{voiceHint}</em>}</footer>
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
