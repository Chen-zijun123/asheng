import { useState } from "react";
import { Icon, type IconName } from "../Icon";

type GuideStep = {
  eyebrow: string;
  title: string;
  description: string;
  points: Array<{ icon: IconName; text: string }>;
  art: "welcome" | "focus" | "universe" | "canvas" | "music";
};

export function OnboardingGuide({ displayName, onRename, onClose }: { displayName: string; onRename: (name: string) => void; onClose: (dontShowAgain: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [draftName, setDraftName] = useState(displayName);
  const previewName = draftName.trim() || displayName;
  const steps: GuideStep[] = [
    {
      eyebrow: "WELCOME / MAKE IT YOURS",
      title: "先给这片空间一个名字",
      description: "它会出现在窗口标题、导航和提醒里。可以是一个昵称、一段暗号，或你喜欢的任何称呼；以后也能在设置中随时更改。",
      points: [{ icon: "edit", text: "名字只影响你的界面，不改变数据" }, { icon: "check", text: "内容默认保存在这台电脑" }, { icon: "spark", text: "风格、明暗与字体都可继续调整" }],
      art: "welcome",
    },
    {
      eyebrow: "FOCUS / EVERYDAY",
      title: "从今天最重要的事开始",
      description: "用待办安排一天，用番茄钟保留专注。透明悬浮窗可以置顶显示，切到其他软件也能继续掌控节奏。",
      points: [{ icon: "check", text: "待办支持优先级、时间与提醒" }, { icon: "timer", text: "专注与休息一键切换" }, { icon: "expand", text: "悬浮窗支持透明度、缩小与关闭" }],
      art: "focus",
    },
    {
      eyebrow: "THINK / CONNECT",
      title: "让想法彼此产生引力",
      description: "日记记录当时的天气与心情，笔记用双向链接把零散想法连接成知识宇宙。关系图支持全屏、缩放和拖动节点；悬停星体会呈现光晕，点击即可回到对应笔记。",
      points: [{ icon: "heart", text: "日记可以保存心情、天气与温度" }, { icon: "link", text: "在笔记中输入 [[笔记名]] 建立连接" }, { icon: "graph", text: "知识宇宙可拖动、缩放和跳转" }],
      art: "universe",
    },
    {
      eyebrow: "CREATE / SHOW THE PATH",
      title: "把思路铺开，也把过程讲清楚",
      description: "白板适合自由涂画和整理灵感；工作流适合把步骤、判断和结果连成路径。两者都能创建多个项目并随时修改或删除。",
      points: [{ icon: "pen", text: "白板支持画笔、文字、图形与导出" }, { icon: "flow", text: "工作流节点可编辑、连接和删除" }, { icon: "play", text: "一键演示会从开头自动运行到结尾" }],
      art: "canvas",
    },
    {
      eyebrow: "LISTEN / IMMERSIVE",
      title: `准备好，进入${previewName}`,
      description: "添加本地音乐，建立不同歌单，再选择氛围层或图形层沉浸模式。你也可以在设置里重新打开这份引导、改名或备份数据。",
      points: [{ icon: "playlist", text: "歌单支持列表循环、单曲循环与随机播放" }, { icon: "fullscreen", text: "色调、动态波形与沉浸全屏" }, { icon: "settings", text: "设置中可以改名、调字体、备份和重看引导" }],
      art: "music",
    },
  ];
  const current = steps[step];
  const commitName = () => onRename(previewName);
  const goToStep = (next: number) => { if (step === 0) commitName(); setStep(next); };
  const closeGuide = () => { commitName(); onClose(dontShowAgain); };

  return <div className="guide-backdrop" role="dialog" aria-modal="true" aria-label="新手引导">
    <section className="guide-dialog">
      <header className="guide-header"><div><span className="guide-mark"><i /><i /></span><span>{previewName} · 新手引导</span><small>Made by Zijun</small></div><button title="关闭引导" onClick={closeGuide}><Icon name="close" size={17} /></button></header>
      <div className="guide-body">
        <GuideArt type={current.art} />
        <div className="guide-copy"><span className="eyebrow">{current.eyebrow}</span><h2>{current.title}</h2><p>{current.description}</p>{step === 0 && <label className="guide-name-field"><span>你希望每天打开它时，看见什么名字？</span><div><input autoFocus maxLength={16} value={draftName} placeholder="例如：阿笙、我的宇宙、灵感房间" onChange={(event) => setDraftName(event.target.value)} /><b>{previewName.slice(0, 1)}</b></div><small>界面预览：欢迎回到「{previewName}」</small></label>}<div className="guide-points">{current.points.map((point) => <div key={point.text}><span><Icon name={point.icon} size={16} /></span><strong>{point.text}</strong></div>)}</div></div>
      </div>
      <footer className="guide-footer"><label><input type="checkbox" checked={dontShowAgain} onChange={(event) => setDontShowAgain(event.target.checked)} /><i /><span>以后不再自动显示</span></label><div className="guide-progress" aria-label={`第 ${step + 1} 步，共 ${steps.length} 步`}>{steps.map((_, index) => <button key={index} className={index === step ? "active" : ""} onClick={() => goToStep(index)} aria-label={`前往第 ${index + 1} 步`} />)}</div><div className="guide-actions">{step > 0 && <button className="secondary-button" onClick={() => goToStep(step - 1)}>上一步</button>}<button className="primary-button" onClick={() => step < steps.length - 1 ? goToStep(step + 1) : closeGuide()}>{step < steps.length - 1 ? (step === 0 ? "就叫这个名字" : "下一步") : `进入${previewName}`}</button></div></footer>
    </section>
  </div>;
}

function GuideArt({ type }: { type: GuideStep["art"] }) {
  if (type === "welcome") return <div className="guide-art guide-welcome" aria-hidden="true"><span className="guide-core"><i /><i /></span>{["check", "note", "pen", "music"].map((icon, index) => <b key={icon} style={{ transform: `translate(-50%,-50%) rotate(${index * 90}deg) translateX(135px) rotate(${index * -90}deg)` }}><Icon name={icon as IconName} size={21} /></b>)}</div>;
  if (type === "focus") return <div className="guide-art guide-focus" aria-hidden="true"><span className="focus-ring"><i>25</i><small>MIN</small></span><span className="focus-line" />{[0, 1, 2].map((index) => <b key={index}><i /></b>)}</div>;
  if (type === "universe") return <div className="guide-art guide-universe" aria-hidden="true"><span className="universe-orbit one" /><span className="universe-orbit two" />{[0, 1, 2, 3, 4].map((index) => <b key={index}><i /></b>)}</div>;
  if (type === "canvas") return <div className="guide-art guide-canvas" aria-hidden="true"><span className="canvas-line one" /><span className="canvas-line two" /><span className="canvas-line three" />{["灵感", "整理", "判断", "行动"].map((label, index) => <b key={label} className={`node-${index}`}><i>{index + 1}</i><strong>{label}</strong></b>)}</div>;
  return <div className="guide-art guide-music" aria-hidden="true"><span className="music-sculpture"><i /><i /><b /></span><div>{Array.from({ length: 18 }, (_, index) => <i key={index} style={{ height: `${8 + (index * 13) % 36}px`, animationDelay: `${index * -45}ms` }} />)}</div></div>;
}
