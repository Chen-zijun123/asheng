import { ChangeEvent, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import type { MusicPlaylist, MusicPlayMode, Track } from "../models";
import { useStoredState } from "../storage";
import { formatAudioTime } from "../utils";
import { AppConfirmDialog, AppFormDialog } from "../components/AppDialog";
import { isMobileRuntime } from "../desktop";

type ImmersiveMode = "pure" | "sculpture";
type AmbientTone = "aurora" | "midnight" | "sunset" | "forest";

const ambientTones: Array<{ id: AmbientTone; name: string; colors: [string, string, string] }> = [
  { id: "aurora", name: "极光", colors: ["#58e1c1", "#7666ff", "#d46fd8"] },
  { id: "midnight", name: "深海", colors: ["#4d86ff", "#17265f", "#64c5e8"] },
  { id: "sunset", name: "暮霞", colors: ["#ff8b68", "#a94e8d", "#56338e"] },
  { id: "forest", name: "苔境", colors: ["#5dca92", "#1d6159", "#d0b46f"] },
];

const playModes = [
  { id: "loop", icon: "repeat", label: "列表循环" },
  { id: "repeat-one", icon: "repeatOne", label: "单曲循环" },
  { id: "shuffle", icon: "shuffle", label: "随机播放" },
] as const;

type Props = {
  displayName: string;
  tracks: Track[];
  currentTrack: Track | null;
  playing: boolean;
  progress: number;
  duration: number;
  volume: number;
  autoFocus: boolean;
  playlists: MusicPlaylist[];
  activePlaylistId: string;
  playMode: MusicPlayMode;
  onSelect: (id: string) => void;
  onPlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (value: number) => void;
  onAddBrowserFiles: (files: FileList | null) => void;
  onPickNative: () => void;
  onRemove: (id: string) => void;
  onToggleFullscreen: () => Promise<boolean>;
  onAutoFocus: (value: boolean) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onSelectPlaylist: (id: string) => void;
  onTogglePlaylistTrack: (playlistId: string, trackId: string) => void;
  onPlayMode: (mode: MusicPlayMode) => void;
};

export function MusicView(props: Props) {
  const { displayName, tracks, currentTrack, playing, progress, duration, volume, autoFocus } = props;
  const browserPicker = useRef<HTMLInputElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [immersiveMode, setImmersiveMode] = useStoredState<ImmersiveMode>("asheng-music-immersive-mode", "sculpture");
  const [ambientTone, setAmbientTone] = useStoredState<AmbientTone>("asheng-music-ambient-tone", "aurora");
  const [lyrics, setLyrics] = useState<Array<{ time: number; text: string }>>([]);
  const [managingPlaylist, setManagingPlaylist] = useState(false);
  const [newPlaylistOpen, setNewPlaylistOpen] = useState(false);
  const [deletingPlaylist, setDeletingPlaylist] = useState<MusicPlaylist | null>(null);
  const activeTone = ambientTones.find((tone) => tone.id === ambientTone) ?? ambientTones[0];
  const activePlaylist = props.playlists.find((playlist) => playlist.id === props.activePlaylistId);
  const visibleTracks = activePlaylist ? tracks.filter((track) => activePlaylist.trackIds.includes(track.id)) : tracks;
  const lyricIndex = lyrics.reduce((current, lyric, index) => lyric.time <= progress ? index : current, -1);
  const activePlayMode = playModes.find((mode) => mode.id === props.playMode) ?? playModes[0];
  const cyclePlayMode = () => {
    const index = playModes.findIndex((mode) => mode.id === props.playMode);
    props.onPlayMode(playModes[(index + 1) % playModes.length].id);
  };
  const addMusic = () => isMobileRuntime() ? browserPicker.current?.click() : props.onPickNative();
  useEffect(() => {
    if (!fullscreen) return;
    document.documentElement.classList.add("music-immersive");
    const leaveWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", leaveWithEscape);
    return () => {
      document.documentElement.classList.remove("music-immersive");
      window.removeEventListener("keydown", leaveWithEscape);
    };
  }, [fullscreen]);
  const toggleFullscreen = async () => {
    const next = !fullscreen;
    setFullscreen(next);
    try {
      await props.onToggleFullscreen();
    } catch (error) {
      // Keep the in-app immersive scene available even if the host rejects
      // native fullscreen (for example inside a browser preview).
      console.warn("无法切换系统全屏，已保留沉浸模式", error);
    }
  };
  const loadLyrics = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLyrics(String(reader.result ?? "").split(/\r?\n/).flatMap((line) => {
      const match = line.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
      return match ? [{ time: Number(match[1]) * 60 + Number(match[2]), text: match[3].trim() }] : [];
    }).sort((a, b) => a.time - b.time));
    reader.readAsText(file, "utf-8");
  };

  if (!currentTrack) return <div className="music-empty panel"><div className="empty-orbit"><Icon name="music" size={38} /></div><span className="eyebrow">LOCAL MUSIC</span><h2>把喜欢的声音带进{displayName}</h2><p>{isMobileRuntime() ? "从手机选择音乐，文件会保存在当前设备，不上传到网络。" : "音乐只从你的电脑读取，不上传到网络。重新打开应用后仍会保留音乐路径。"}</p><div><button className="primary-button" onClick={addMusic}><Icon name="plus" size={16} />添加本地音乐</button>{!isMobileRuntime() && <button className="secondary-button" onClick={() => browserPicker.current?.click()}>浏览器方式添加</button>}</div><input ref={browserPicker} hidden type="file" multiple accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg" onChange={(event) => props.onAddBrowserFiles(event.target.files)} /></div>;

  return <div className={`music-page immersive-${immersiveMode} tone-${ambientTone} ${fullscreen ? "fullscreen" : ""} ${playing ? "is-playing" : "is-paused"}`} style={{ "--track-color": currentTrack.color, "--tone-a": activeTone.colors[0], "--tone-b": activeTone.colors[1], "--tone-c": activeTone.colors[2] } as React.CSSProperties}>
    <div className="music-ambient"><i /><i /><i /></div>
    <div className="pure-ambient-field" aria-hidden="true"><div className="pure-bloom"><i /><i /><i /><i /></div><div className="pure-ripples"><i /><i /><i /><i /></div><div className="pure-wave">{Array.from({ length: 56 }, (_, index) => <i key={index} style={{ "--height": `${24 + (index * 17) % 66}px`, "--speed": `${.65 + (index % 7) * .1}s`, animationDelay: `${index * -31}ms` } as React.CSSProperties} />)}</div><div className="pure-particles">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{ left: `${(index * 43) % 97}%`, top: `${(index * 67) % 89}%`, "--float-speed": `${5 + index * .09}s` } as React.CSSProperties} />)}</div></div>
    <div className="immersive-scene" aria-hidden="true"><i /><i /><i /><span className="immersive-horizon" /><span className="immersive-grain" /></div>
    {fullscreen && <div className="immersive-chrome" aria-hidden="true"><div><span>{displayName.toUpperCase()}</span><b>PRIVATE LISTENING ROOM</b></div><div><span>LOCAL / 05.3</span><b>{immersiveMode === "pure" ? "AMBIENCE LAYER" : "GRAPHIC LAYER"}</b></div></div>}
    <div className="music-visual-controls"><div className="visual-mode-switch" aria-label="音乐视觉层"><button className={immersiveMode === "pure" ? "active" : ""} onClick={() => setImmersiveMode("pure")}><span className="visual-mode-icon pure-icon"><i /><i /><i /></span><span><strong>氛围层</strong><small>流动光场</small></span></button><button className={immersiveMode === "sculpture" ? "active" : ""} onClick={() => setImmersiveMode("sculpture")}><span className="visual-mode-icon sculpture-icon"><i /><i /><b /></span><span><strong>图形层</strong><small>氛围图腾</small></span></button></div><div className="ambient-tone-switch"><span>氛围色调</span>{ambientTones.map((tone) => <button key={tone.id} className={ambientTone === tone.id ? "active" : ""} title={tone.name} aria-label={`${tone.name}色调`} onClick={() => setAmbientTone(tone.id)} style={{ "--swatch-a": tone.colors[0], "--swatch-b": tone.colors[1], "--swatch-c": tone.colors[2] } as React.CSSProperties}><i /></button>)}</div></div>
    <button className="music-fullscreen" aria-pressed={fullscreen} title={fullscreen ? "退出沉浸全屏" : "进入氛围感全屏"} onClick={() => void toggleFullscreen()}>{fullscreen ? <Icon name="close" /> : <span className="fullscreen-orb" aria-hidden="true"><i /><i /><b /></span>}</button>
    {immersiveMode === "pure" && <div className="pure-track-caption"><span>NOW FLOWING · {activeTone.name}</span><strong>{currentTrack.title}</strong><small>{currentTrack.artist}</small></div>}
    <section className="now-playing">
      <div className={"album-art " + (playing ? "spinning" : "")}><div className="album-orbit"><span /><span /><span /></div><div className="album-core"><div className="abstract-sculpture"><i className="sculpture-loop one" /><i className="sculpture-loop two" /><i className="sculpture-loop three" /><b /></div></div></div>
      <div className="track-copy"><span className="eyebrow">NOW PLAYING · LOCAL</span><h2>{currentTrack.title}</h2><p>{currentTrack.artist}</p><label className="lyrics-picker">加载 LRC 歌词<input type="file" accept=".lrc,text/plain" onChange={loadLyrics} /></label></div>
      <div className="lyrics-display"><strong>{lyricIndex >= 0 ? lyrics[lyricIndex].text : "让声音把注意力带回此刻"}</strong><span>{lyricIndex >= 0 && lyrics[lyricIndex + 1] ? lyrics[lyricIndex + 1].text : `${displayName.toUpperCase()} · LOCAL AMBIENCE`}</span></div>
      <div className={"music-spectro " + (playing ? "alive" : "")} aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ "--base": `${3 + (index * 7) % 12}px`, "--peak": `${8 + (index * 11) % 18}px`, "--full": `${16 + (index * 13) % 28}px`, "--speed": `${.68 + (index % 5) * .09}s`, "--delay": `${index * -37}ms` } as React.CSSProperties} />)}</div>
      <div className="main-progress"><div><span>{formatAudioTime(progress)}</span><span>{formatAudioTime(duration || currentTrack.duration)}</span></div><input aria-label="音乐进度" type="range" min="0" max={Math.max(duration, currentTrack.duration, 1)} step="0.1" value={Math.min(progress, Math.max(duration, 1))} onChange={(event) => props.onSeek(Number(event.target.value))} /></div>
      <div className="transport"><button className="transport-mode-cycle" title={`${activePlayMode.label} · 点击切换`} aria-label={`${activePlayMode.label}，点击切换播放模式`} onClick={cyclePlayMode}><Icon name={activePlayMode.icon} size={14} /><span>{activePlayMode.label}</span></button><div className="transport-center"><button title="上一首" aria-label="上一首" onClick={props.onPrevious}><Icon name="prev" /></button><button className="play-main" title={playing ? "暂停" : "播放"} onClick={props.onPlayPause}><Icon name={playing ? "pause" : "play"} size={24} /></button><button title="下一首" aria-label="下一首" onClick={props.onNext}><Icon name="next" /></button></div></div>
      <div className="sound-row"><Icon name="volume" size={17} /><input aria-label="音量" type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => props.onVolume(Number(event.target.value))} /><span>{Math.round(volume * 100)}%</span></div>
      {fullscreen && <div className="immersive-hint"><span>ESC</span> 退出沉浸 · 音乐始终留在本地</div>}
    </section>
    <aside className="queue panel">
      <div className="panel-heading"><div><span className="eyebrow">MUSIC LIBRARY</span><h3>{activePlaylist?.name ?? "全部音乐"}</h3></div><div><button className="text-button" onClick={addMusic}>添加音乐 ＋</button>{!isMobileRuntime() && <button className="icon-button" title="浏览器方式添加" onClick={() => browserPicker.current?.click()}><Icon name="folder" size={16} /></button>}<input ref={browserPicker} hidden type="file" multiple accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg" onChange={(event) => props.onAddBrowserFiles(event.target.files)} /></div></div>
      <div className="library-layout">
        <nav className="playlist-rail" aria-label="歌单"><div className="playlist-rail-head"><span>歌单</span><button title="新建歌单" onClick={() => setNewPlaylistOpen(true)}><Icon name="plus" size={14} /></button></div><button className={props.activePlaylistId === "all" ? "active" : ""} onClick={() => { props.onSelectPlaylist("all"); setManagingPlaylist(false); }}><Icon name="music" size={14} /><span>全部音乐</span><em>{tracks.length}</em></button>{props.playlists.map((playlist) => <div className="playlist-rail-row" key={playlist.id}><button className={props.activePlaylistId === playlist.id ? "active" : ""} onClick={() => { props.onSelectPlaylist(playlist.id); setManagingPlaylist(false); }}><Icon name="playlist" size={14} /><span>{playlist.name}</span><em>{playlist.trackIds.length}</em></button><button className="playlist-remove" title="删除歌单（不会删除音乐）" onClick={() => setDeletingPlaylist(playlist)}><Icon name="close" size={11} /></button></div>)}</nav>
        <div className={"library-main " + (!activePlaylist ? "no-toolbar" : "")}>
          {activePlaylist && <div className="library-toolbar"><span>当前歌单</span><button className={"playlist-manage " + (managingPlaylist ? "active" : "")} onClick={() => setManagingPlaylist(!managingPlaylist)}>{managingPlaylist ? "完成" : "管理歌曲"}</button></div>}
          {managingPlaylist && activePlaylist ? <div className="playlist-manager"><p>选择要放入“{activePlaylist.name}”的音乐</p>{tracks.map((item) => <label key={item.id}><input type="checkbox" checked={activePlaylist.trackIds.includes(item.id)} onChange={() => props.onTogglePlaylistTrack(activePlaylist.id, item.id)} /><i /><span><strong>{item.title}</strong><small>{item.artist}</small></span></label>)}</div> : <div className="track-list">{visibleTracks.length ? visibleTracks.map((item, index) => <div key={item.id} className={"track-row " + (item.id === currentTrack.id ? "active" : "")}><button className="track-select" onClick={() => props.onSelect(item.id)}><span className="track-thumb" style={{ background: item.color }}>{item.id === currentTrack.id && playing ? "▮▮" : String(index + 1).padStart(2, "0")}</span><span><strong>{item.title}</strong><small>{item.artist}</small></span><em>{formatAudioTime(item.duration)}</em></button><button className="track-delete" title={`从${displayName}音乐库移除（不会删除原文件）`} onClick={() => props.onRemove(item.id)}><Icon name="trash" size={15} /></button></div>) : <div className="playlist-empty"><Icon name="playlist" size={26} /><strong>这个歌单还是空的</strong><span>点击“管理歌曲”把音乐放进来</span></div>}</div>}
        </div>
      </div>
      <div className="focus-playlist"><Icon name="timer" /><div><strong>专注联动</strong><span>番茄钟开始时自动播放当前音乐</span></div><label className="switch"><input type="checkbox" checked={autoFocus} onChange={(event) => props.onAutoFocus(event.target.checked)} /><i /></label></div>
    </aside>
    {newPlaylistOpen && <AppFormDialog title="新建歌单" description="按心情、场景或一天中的时刻，把喜欢的声音放在一起。" confirmLabel="创建歌单" fields={[{ name: "name", label: "歌单名称", placeholder: "例如：夜航、雨天、安静工作", required: true }]} onSubmit={(values) => { props.onCreatePlaylist(values.name); setNewPlaylistOpen(false); }} onClose={() => setNewPlaylistOpen(false)} />}
    {deletingPlaylist && <AppConfirmDialog title={`删除歌单“${deletingPlaylist.name}”？`} description="只会删除歌单，音乐仍会保留在本地音乐库中。" confirmLabel="删除歌单" onConfirm={() => { props.onDeletePlaylist(deletingPlaylist.id); setDeletingPlaylist(null); }} onClose={() => setDeletingPlaylist(null)} />}
  </div>;
}
