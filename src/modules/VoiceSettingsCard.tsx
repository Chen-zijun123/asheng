import { Dispatch, SetStateAction, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { AppSettings, VoiceEngine } from "../models";
import { cloneVoiceSample } from "../voice/cloud";
import { CLONE_PROMPT, CLONE_SAMPLE_LIMIT_BYTES, CLONE_VOICE_ID, CLOUD_VOICES, DASHSCOPE_DEFAULT_BASE } from "../voice/protocol";
import { startUtteranceRecorder, type UtteranceRecorder } from "../voice/recorder";
import { clearVoiceSecret, readVoiceSecretStatus, saveVoiceSecret, type VoiceSecretStatus } from "../voice/secrets";
import { publicVoiceError, speakText, stopSpeaking } from "../voice/speak";

const PREVIEW_LINE = "我在。今天可以问我待办、天气，或者让我开始专注。";

export function VoiceSettingsCard({ settings, setSettings }: {
  settings: AppSettings;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
}) {
  const [status, setStatus] = useState<VoiceSecretStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [secretError, setSecretError] = useState("");
  const [secretNote, setSecretNote] = useState("");
  const [savingSecret, setSavingSecret] = useState(false);
  const [sample, setSample] = useState<Blob | null>(null);
  const [sampleName, setSampleName] = useState("");
  const [cloneLabel, setCloneLabel] = useState(settings.voice.clonedVoiceLabel || "我的声音");
  const [recording, setRecording] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState("");
  const [previewNote, setPreviewNote] = useState("");
  const recorderRef = useRef<UtteranceRecorder | null>(null);

  const refreshStatus = async () => {
    const next = await readVoiceSecretStatus();
    setStatus(next);
    setBaseUrl(next.baseUrl && next.baseUrl !== DASHSCOPE_DEFAULT_BASE ? next.baseUrl : "");
  };

  useEffect(() => {
    void refreshStatus().catch(() => setStatus({ configured: false, source: "none", baseUrl: DASHSCOPE_DEFAULT_BASE }));
    return () => {
      recorderRef.current?.cancel();
      stopSpeaking();
    };
  }, []);

  const updateVoice = (patch: Partial<AppSettings["voice"]>) => {
    setSettings((current) => ({ ...current, voice: { ...current.voice, ...patch } }));
  };

  const saveSecret = async () => {
    setSavingSecret(true);
    setSecretError("");
    setSecretNote("");
    try {
      await saveVoiceSecret(apiKey, baseUrl);
      setApiKey("");
      await refreshStatus();
      setSecretNote("密钥只保存在本机，不会写入备份。");
    } catch (error) {
      setSecretError(publicVoiceError(error));
    } finally {
      setSavingSecret(false);
    }
  };

  const clearSecret = async () => {
    setSavingSecret(true);
    setSecretError("");
    setSecretNote("");
    try {
      await clearVoiceSecret();
      setApiKey("");
      setBaseUrl("");
      await refreshStatus();
      setSecretNote("已清除设置里保存的密钥。若本机环境变量里还有密钥，云端语音仍可使用。");
    } catch (error) {
      setSecretError(publicVoiceError(error));
    } finally {
      setSavingSecret(false);
    }
  };

  const toggleSampleRecording = () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    const utterance = startUtteranceRecorder({ maxMs: 30_000, endOnSilence: false });
    recorderRef.current = utterance;
    setRecording(true);
    setCloneError("");
    void utterance.result.then((blob) => {
      if (blob.size < 800) {
        setCloneError("样本太短。请朗读提示句，大约 10 到 20 秒。");
        return;
      }
      setSample(blob);
      setSampleName("刚刚录下的样本");
    }).catch((error: unknown) => {
      const message = publicVoiceError(error);
      if (!message.includes("已取消")) setCloneError(message);
    }).finally(() => {
      setRecording(false);
      recorderRef.current = null;
    });
  };

  const chooseSample = (file?: File) => {
    if (!file) return;
    if (file.size > CLONE_SAMPLE_LIMIT_BYTES) {
      setCloneError("样本请控制在 8MB 以内。");
      return;
    }
    setCloneError("");
    setSample(file);
    setSampleName(file.name);
  };

  const cloneSample = async () => {
    if (!sample) {
      setCloneError("请先录制或上传一段单人清晰的声音。");
      return;
    }
    setCloning(true);
    setCloneError("");
    try {
      const label = cloneLabel.trim().slice(0, 16) || "我的声音";
      const voiceId = await cloneVoiceSample(sample, label);
      updateVoice({ engine: "dashscope", cloudVoiceId: CLONE_VOICE_ID, clonedVoiceId: voiceId, clonedVoiceLabel: label });
      setSecretNote(`已保存复刻音色「${label}」，并用于云端播报。`);
    } catch (error) {
      setCloneError(publicVoiceError(error));
    } finally {
      setCloning(false);
    }
  };

  const statusLine = !status ? "正在检查本机密钥…" : status.configured
    ? status.source === "env" ? "已从本机环境变量读取密钥，设置页保存后会改用这里的密钥。" : "本机已保存密钥。"
    : "还没有密钥。可以先用系统语音，配置后再切换云端。";

  return <section className="settings-card panel voice-settings-card">
    <div className="setting-title"><span className="glow-icon"><Icon name="volume" /></span><div><h3>智能助手语音</h3><p>回答仍由本机规则生成。云端使用百炼 CosyVoice 播报，并用短样本复刻音色；没有密钥时回到系统语音。</p></div></div>
    <div className="voice-engine-options" role="group" aria-label="语音来源">{([
      ["system", "系统语音", "Windows 语音识别与播报"],
      ["dashscope", "云端 CosyVoice", "识别、播报与音色复刻"],
    ] as const).map(([id, name, note]) => <button key={id} type="button" className={settings.voice.engine === id ? "active" : ""} onClick={() => updateVoice({ engine: id as VoiceEngine })}><strong>{name}</strong><small>{note}</small></button>)}</div>
    <div className="toggle-row"><span>播报助手的回答</span><label className="switch"><input type="checkbox" checked={settings.voice.speakReplies} onChange={(event) => updateVoice({ speakReplies: event.target.checked })} /><i /></label></div>
    <div className="voice-choice-grid" role="listbox" aria-label="云端音色">{CLOUD_VOICES.map((voice) => <button key={voice.id} type="button" className={settings.voice.cloudVoiceId === voice.id ? "active" : ""} onClick={() => updateVoice({ cloudVoiceId: voice.id })}><strong>{voice.name}</strong><small>{voice.trait}</small></button>)}
      <button type="button" className={settings.voice.cloudVoiceId === CLONE_VOICE_ID ? "active" : ""} disabled={!settings.voice.clonedVoiceId} onClick={() => updateVoice({ cloudVoiceId: CLONE_VOICE_ID })}><strong>{settings.voice.clonedVoiceLabel || "复刻音色"}</strong><small>{settings.voice.clonedVoiceId ? "使用已复刻的声音" : "完成复刻后可选"}</small></button>
    </div>
    <div className="voice-inline-actions"><button type="button" className="secondary-button" onClick={() => { setPreviewNote(""); void speakText(PREVIEW_LINE, settings.voice, { onNotice: setPreviewNote }); }}><Icon name="volume" size={14} />试听当前音色</button></div>
    {previewNote && <p className="voice-note">{previewNote}</p>}

    <div className="voice-key-form">
      <label><span>DashScope API Key</span><input type="password" autoComplete="off" value={apiKey} placeholder={status?.configured ? "已配置，留空则不修改" : "sk- 开头的本机密钥"} onChange={(event) => setApiKey(event.target.value)} /></label>
      <label><span>接口地址（可选）</span><input value={baseUrl} placeholder={DASHSCOPE_DEFAULT_BASE} onChange={(event) => setBaseUrl(event.target.value)} /></label>
      <div className="voice-inline-actions"><button type="button" className="secondary-button" disabled={savingSecret} onClick={() => void saveSecret()}>{savingSecret ? "保存中" : "保存到本机"}</button><button type="button" className="secondary-button" disabled={savingSecret || !status?.configured} onClick={() => void clearSecret()}>清除已保存密钥</button></div>
      <p className="voice-note">{statusLine}</p>
      {secretError && <p className="voice-note error">{secretError}</p>}
      {secretNote && <p className="voice-note">{secretNote}</p>}
    </div>

    <div className="voice-clone-block">
      <strong>复刻一段自己的声音</strong>
      <p>用单人、安静、大约 10 到 20 秒的样本即可。支持当场录制，或上传 wav、mp3、m4a、webm。复刻音色会记在百炼账号下，阿笙只在本机记住它的编号。</p>
      <p className="voice-sample-prompt">{CLONE_PROMPT}</p>
      <label className="display-name-field voice-clone-label"><span>音色名称</span><input maxLength={16} value={cloneLabel} onChange={(event) => setCloneLabel(event.target.value.slice(0, 16))} /></label>
      <div className="voice-inline-actions">
        <button type="button" className="secondary-button" onClick={toggleSampleRecording}><Icon name="volume" size={14} />{recording ? "停止录制" : "录制样本"}</button>
        <label className="secondary-button restore-picker">上传样本<input type="file" accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg" onChange={(event) => { chooseSample(event.target.files?.[0]); event.target.value = ""; }} /></label>
        <button type="button" className="secondary-button" disabled={cloning || !sample || !status?.configured} onClick={() => void cloneSample()}>{cloning ? "复刻中" : "开始复刻"}</button>
      </div>
      {sampleName && <p className="voice-note">当前样本：{sampleName}</p>}
      {settings.voice.clonedVoiceId && <p className="voice-note">已有复刻音色 {settings.voice.clonedVoiceLabel || "未命名"} · {settings.voice.clonedVoiceId}</p>}
      {cloneError && <p className="voice-note error">{cloneError}</p>}
    </div>
  </section>;
}
