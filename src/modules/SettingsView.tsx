import { Dispatch, SetStateAction, useState } from "react";
import { hideCompanionWindow, prepareNotifications, showCompanionWindow } from "../desktop";
import { Icon } from "../Icon";
import type { AppSettings, ThemeMode, ThemeStyle, WeatherNow } from "../models";
import { locateWeatherLocation, searchWeatherLocation } from "../weather";
import { ChatSettingsCard } from "./ChatSettingsCard";
import { VoiceSettingsCard } from "./VoiceSettingsCard";

const styles: Array<{ id: ThemeStyle; name: string; note: string }> = [
  { id: "tech", name: "极简科技", note: "克制、清晰、冷静" },
  { id: "cyber", name: "赛博朋克", note: "霓虹、网格、高对比" },
  { id: "literary", name: "文艺", note: "纸感、暖色、柔和" },
];

export function SettingsView({ themeMode, setThemeMode, themeStyle, setThemeStyle, settings, setSettings, weatherNow, weatherLoading, onRefreshWeather, onBackup, onRestore, onOpenGuide }: {
  themeMode: ThemeMode;
  setThemeMode: Dispatch<SetStateAction<ThemeMode>>;
  themeStyle: ThemeStyle;
  setThemeStyle: Dispatch<SetStateAction<ThemeStyle>>;
  settings: AppSettings;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  weatherNow: WeatherNow | null;
  weatherLoading: boolean;
  onRefreshWeather: () => void;
  onBackup: () => void;
  onRestore: (file?: File) => void;
  onOpenGuide: () => void;
}) {
  const [weatherQuery, setWeatherQuery] = useState(settings.weatherLocation?.label ?? "");
  const [weatherError, setWeatherError] = useState("");
  const [findingWeather, setFindingWeather] = useState(false);
  const chooseWeatherLocation = async (source: "city" | "current") => {
    setFindingWeather(true);
    setWeatherError("");
    try {
      const location = source === "current" ? await locateWeatherLocation() : await searchWeatherLocation(weatherQuery);
      setWeatherQuery(location.label);
      setSettings((current) => ({ ...current, liveWeather: true, weatherLocation: location }));
    } catch (error) {
      setWeatherError(error instanceof Error ? error.message : "无法更新天气位置");
    } finally {
      setFindingWeather(false);
    }
  };
  return <div className="settings-page">
    <section className="settings-card panel">
      <div className="setting-title"><span className="glow-icon"><Icon name="spark" /></span><div><h3>视觉风格</h3><p>风格和明暗可以自由组合，切换后立即保存。</p></div></div>
      <div className="style-options">{styles.map((style) => <button key={style.id} className={themeStyle === style.id ? "active" : ""} onClick={() => setThemeStyle(style.id)}><span className={"style-preview preview-" + style.id}><i /><i /><i /></span><strong>{style.name}</strong><small>{style.note}</small></button>)}</div>
      <div className="mode-options"><span>明暗模式</span><button className={themeMode === "light" ? "active" : ""} onClick={() => setThemeMode("light")}><Icon name="sun" size={16} />浅色</button><button className={themeMode === "dark" ? "active" : ""} onClick={() => setThemeMode("dark")}><Icon name="moon" size={16} />深色</button></div>
    </section>
    <section className="settings-card panel weather-settings-card">
      <div className="setting-title"><span className="glow-icon"><Icon name="weather" /></span><div><h3>实时天气</h3><p>选择城市或使用当前位置，每 30 分钟自动更新；断网时保留上一次结果。</p></div></div>
      <div className="weather-current"><span className="weather-orb"><Icon name="weather" size={22} /></span><div>{weatherNow ? <><strong>{weatherNow.condition} · {Math.round(weatherNow.temperature)}°C</strong><span>{weatherNow.label} · 体感 {Math.round(weatherNow.apparentTemperature)}°C · 湿度 {weatherNow.humidity}%</span></> : <><strong>{settings.weatherLocation ? "等待获取天气" : "尚未设置城市"}</strong><span>{settings.weatherLocation?.label ?? "设置后会同步到顶部与悬浮窗"}</span></>}</div><button className="secondary-button" disabled={!settings.weatherLocation || weatherLoading} onClick={onRefreshWeather}>{weatherLoading ? "更新中" : "刷新"}</button></div>
      <div className="weather-location-form"><input value={weatherQuery} onChange={(event) => setWeatherQuery(event.target.value)} placeholder="输入城市，例如：杭州" onKeyDown={(event) => { if (event.key === "Enter") void chooseWeatherLocation("city"); }} /><button className="secondary-button" disabled={findingWeather} onClick={() => void chooseWeatherLocation("city")}>搜索城市</button><button className="secondary-button" disabled={findingWeather} onClick={() => void chooseWeatherLocation("current")}><Icon name="weather" size={14} />使用当前位置</button></div>
      {weatherError && <p className="weather-error">{weatherError}</p>}
      <div className="toggle-row"><span>在界面与悬浮窗显示实时天气</span><label className="switch"><input type="checkbox" checked={settings.liveWeather} disabled={!settings.weatherLocation} onChange={(event) => setSettings((current) => ({ ...current, liveWeather: event.target.checked }))} /><i /></label></div>
      <a className="weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo · CC BY 4.0</a>
    </section>
    <section className="settings-card panel">
      <div className="setting-title"><span className="glow-icon"><Icon name="edit" /></span><div><h3>名称与字体</h3><p>朋友安装后，可以把界面改成自己喜欢的名字，并选择更舒服的阅读字号。</p></div></div>
      <label className="display-name-field"><span>软件显示名称</span><input maxLength={16} value={settings.displayName} onChange={(event) => setSettings((current) => ({ ...current, displayName: event.target.value.slice(0, 16) }))} onBlur={() => setSettings((current) => ({ ...current, displayName: current.displayName.trim() || "阿笙" }))} /><small>会同步修改侧栏、标题栏、音乐空间和悬浮窗；安装包文件名仍保留“阿笙”。</small></label>
      <div className="text-size-setting"><div><strong>阅读字号</strong><span>重点放大日记的心情/天气，以及待办悬浮窗中的文字。</span></div><div className="text-size-options">{([
        ["standard", "标准"],
        ["comfortable", "舒适"],
        ["large", "大字"],
      ] as const).map(([id, label]) => <button key={id} className={settings.textSize === id ? "active" : ""} onClick={() => setSettings((current) => ({ ...current, textSize: id }))}>{label}</button>)}</div></div>
      <div className="companion-setting"><img src="/companions/zijun-chibi-human-v1.png" alt="灵宠人物预览" /><div><strong>桌面悬浮灵宠</strong><span>独立透明置顶窗口，可拖到桌面任意位置，并显示在浏览器、微信、文档等其他软件上方。</span><label><small>灵宠名字</small><input maxLength={12} value={settings.companionName} onChange={(event) => setSettings((current) => ({ ...current, companionName: event.target.value.slice(0, 12) }))} onBlur={() => setSettings((current) => ({ ...current, companionName: current.companionName.trim() || "小栖" }))} /></label><button className="companion-show-button" disabled={!settings.companionEnabled} onClick={() => void showCompanionWindow()}><Icon name="spark" size={13} />立即显示到桌面</button></div><label className="switch"><input type="checkbox" checked={settings.companionEnabled} onChange={(event) => { const checked = event.target.checked; setSettings((current) => ({ ...current, companionEnabled: checked })); if (checked) void showCompanionWindow(); else void hideCompanionWindow(); }} /><i /></label></div>
    </section>
    <ChatSettingsCard />
    <VoiceSettingsCard settings={settings} setSettings={setSettings} />
    <section className="settings-card panel">
      <div className="setting-title"><span className="glow-icon"><Icon name="folder" /></span><div><h3>本地数据</h3><p>待办、日记、笔记、白板与工作流均保存在本机。</p></div></div>
      <div className="data-path"><span>数据目录</span><code>%APPDATA%\com.novadesk.personal</code></div>
      <p className="voice-note">对话密钥在 chat-secrets.json，语音密钥在 voice-secrets.json。清除其中一个不会动另一个，也都不会进入上面的 JSON 备份。</p>
      <div className="settings-actions"><button className="secondary-button" onClick={onBackup}>创建完整备份</button><label className="secondary-button restore-picker">从备份恢复<input type="file" accept=".json,application/json" onChange={(event) => onRestore(event.target.files?.[0])} /></label></div>
    </section>
    <section className="settings-card panel">
      <div className="setting-title"><span className="glow-icon"><Icon name="bell" /></span><div><h3>提醒与后台</h3><p>这些选项会在本机自动保存。</p></div></div>
      {([
        ["notifications", "提醒总开关：置顶弹窗与系统通知"],
        ["reminderSound", "提醒时播放声音"],
        ["trayWhenActive", "音乐或计时运行时缩到托盘"],
        ["rememberFloating", "记住悬浮窗位置与折叠状态"],
        ["showOnboarding", "每次启动显示新手引导"],
      ] as const).map(([key, label]) => <div className={"toggle-row " + (key === "reminderSound" && !settings.notifications ? "disabled" : "")} key={key}><span>{label}</span><label className="switch"><input type="checkbox" checked={settings[key]} disabled={key === "reminderSound" && !settings.notifications} onChange={(event) => { const checked = event.target.checked; if (key === "notifications" && checked) void prepareNotifications(); setSettings((current) => ({ ...current, [key]: checked })); }} /><i /></label></div>)}
      <div className="guide-setting-action"><div><strong>需要重新熟悉功能？</strong><span>随时打开完整的新手引导，不会修改已有数据。</span></div><button className="secondary-button" onClick={onOpenGuide}><Icon name="spark" size={15} />重新查看引导</button></div>
    </section>
  </div>;
}
