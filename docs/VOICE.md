# 智能助手语音

这一版只升级「听」和「说」。问句的回答仍走原来的本地规则：待办、天气、专注，以及其他问题的固定说明。没有接入新的开放问答模型，也没有唤醒词、打断或实时通话。

## 怎么用

1. 打开「智能助手」，点击输入框旁的麦克风，说完一句后会自动结束；也可以再点一次提前结束。
2. 识别出的文字按原来的规则回答，并播报这段回答。
3. 在「设置 → 智能助手语音」里选择来源：
   - **系统语音**：继续使用 Web Speech 识别和 `speechSynthesis` 播报。桌面 WebView 经常没有系统识别，这时文字输入和系统播报仍然可用。
   - **云端 CosyVoice**：用本机密钥做一次识别和 CosyVoice 播报。没有密钥或请求失败时，会退回系统语音，并在对话底部说明。
4. 云端音色可以在预置列表里选。试听按钮会读一句固定的本地提示。
5. 复刻音色：录制或上传大约 10 到 20 秒的单人清晰样本（wav、mp3、m4a 或 webm，8MB 以内），填写名称后开始复刻。成功后会自动改用这个音色播报。

麦克风和摄像头都只在你点击后打开。复刻样本和提问录音会发给当前配置的语音接口；待办等内容不会因此上传。手势画面仍留在本机。

## 密钥放在哪里

密钥不会进入 JSON 备份，也不要提交到仓库。

桌面版按这个顺序读取：

1. 应用数据目录里的 `voice-secrets.json`（设置页「保存到本机」会写这个文件）。Windows 上目录是 `%APPDATA%\com.novadesk.personal`。
2. 进程环境变量 `DASHSCOPE_API_KEY`。
3. 从仓库目录运行时，旁边的 `.env` 里的 `DASHSCOPE_API_KEY`。

浏览器里 `npm run dev` 没有 Rust 命令，改用本机 `localStorage`，或 `.env` 里的 `VITE_DASHSCOPE_API_KEY`。后者会被 Vite 打进前端，只适合本机调试。

接口默认是华北 2（北京）：

`https://dashscope.aliyuncs.com`

CosyVoice 的 HTTP 合成和大部分系统音色以北京为主。密钥要和地域一致。国际站可以在设置里把接口地址改成 `https://dashscope-intl.aliyuncs.com`，或设置 `DASHSCOPE_BASE_URL`。部分音色只在北京提供，换地域后如果播报失败，换一个音色或改回北京。

变量名见仓库根目录的 `.env.example`。把该文件复制为 `.env` 后再填写。

## 当前接入的接口

云端供应商是阿里云百炼 DashScope，调用的是公开 HTTP 接口：

| 用途 | 模型 | 路径 |
| --- | --- | --- |
| 一次识别 | `qwen3-asr-flash` | `/api/v1/services/aigc/multimodal-generation/generation` |
| 播报 | `cosyvoice-v3-flash` | `/api/v1/services/audio/tts/SpeechSynthesizer` |
| 复刻 | `voice-enrollment`，目标模型同上 | `/api/v1/services/audio/tts/customization` |

复刻请求使用样本的 Data URI，前缀只保留英文字母和数字。返回的 `voice_id` 存在本机设置里，下次播报把它当作 `voice`。预置音色包括龙安洋、龙安欢、龙安温、龙安朗、龙小淳、龙安昀、龙婉和龙安智，都对应 `cosyvoice-v3-flash`。

桌面版由 Tauri 命令代发这些请求，避免 WebView 跨域，并在下载合成音频时去掉密钥。浏览器调试直接 `fetch`，若被跨域拦截，请改用桌面版。

## 没有接上、但可以以后加的供应商

设置里的来源目前是「系统」和「DashScope」。换供应商时沿这个开关加，不必改回答逻辑。

- Azure Speech：识别、神经语音，以及 Custom Neural Voice 一类的定制音色。
- 火山引擎 / 豆包语音：也提供短样本声音复刻。
- OpenAI 语音：转写和 `gpt-4o-mini-tts` 播报。它没有与 CosyVoice `voice-enrollment` 相同的复刻接口。

这些都还没有写进代码。
