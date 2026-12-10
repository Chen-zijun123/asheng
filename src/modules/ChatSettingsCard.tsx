import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { clearChatSecret, readChatSecretStatus, saveChatSecret, type ChatSecretStatus } from "../assistant/chatSecrets";
import { DASHSCOPE_DEFAULT_BASE } from "../voice/protocol";
import { publicVoiceError } from "../voice/speak";

export function ChatSettingsCard() {
  const [status, setStatus] = useState<ChatSecretStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const refreshStatus = async () => {
    const next = await readChatSecretStatus();
    setStatus(next);
    setBaseUrl(next.baseUrl && next.baseUrl !== DASHSCOPE_DEFAULT_BASE ? next.baseUrl : "");
  };

  useEffect(() => {
    void refreshStatus().catch(() => setStatus({ configured: false, source: "none", baseUrl: DASHSCOPE_DEFAULT_BASE }));
  }, []);

  const save = async () => {
    setSaving(true);
    setError("");
    setNote("");
    try {
      await saveChatSecret(apiKey, baseUrl);
      setApiKey("");
      await refreshStatus();
      setNote("对话密钥已单独保存在本机，不会写入备份，也不会改动语音密钥。");
    } catch (saveError) {
      setError(publicVoiceError(saveError));
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setSaving(true);
    setError("");
    setNote("");
    try {
      await clearChatSecret();
      setApiKey("");
      setBaseUrl("");
      await refreshStatus();
      setNote("已清除对话密钥。语音密钥还在，不受影响。");
    } catch (clearError) {
      setError(publicVoiceError(clearError));
    } finally {
      setSaving(false);
    }
  };

  const statusLine = !status ? "正在检查对话密钥…" : status.configured
    ? status.source === "env" ? "已从本机的对话环境变量读取。在这里保存后，会改用这一份。" : "本机已保存对话密钥。"
    : "还没有对话密钥。语音那边已经保存的密钥不会自动用到这里。";

  return <section className="settings-card panel voice-settings-card">
    <div className="setting-title"><span className="glow-icon"><Icon name="spark" /></span><div><h3>对话模型</h3><p>开放问题由通义千问回答，并用当前选中的声音播报。这里的密钥只负责聊天，和语音的识别、播报、复刻分开保存。</p></div></div>
    <div className="voice-key-form">
      <label><span>对话 API Key</span><input type="password" autoComplete="off" value={apiKey} placeholder={status?.configured ? "已配置，留空则不修改" : "单独填写，可与语音使用同一把阿里云密钥"} onChange={(event) => setApiKey(event.target.value)} /></label>
      <label><span>对话接口地址（可选）</span><input value={baseUrl} placeholder={DASHSCOPE_DEFAULT_BASE} onChange={(event) => setBaseUrl(event.target.value)} /></label>
      <div className="voice-inline-actions"><button type="button" className="secondary-button" disabled={saving} onClick={() => void save()}>{saving ? "保存中" : "保存对话密钥"}</button><button type="button" className="secondary-button" disabled={saving || !status?.configured} onClick={() => void clear()}>清除对话密钥</button></div>
      <p className="voice-note">{statusLine}</p>
      {error && <p className="voice-note error">{error}</p>}
      {note && <p className="voice-note">{note}</p>}
    </div>
  </section>;
}
