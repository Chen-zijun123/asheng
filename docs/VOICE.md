# 智能助手语音和对话

待办、天气、专注仍直接读阿笙里的本机数据。其他问题交给通义千问 `qwen-plus` 回答，再用当前选中的声音说出来；如果已经复刻了音色，就用复刻音色。没有唤醒词、打断或实时通话。

语音和对话各有一套密钥，即使两边都是阿里云百炼，也不会共用同一个保存位置。

## 怎么用

1. 打开「智能助手」，点击输入框旁的麦克风，说完一句后会自动结束；也可以再点一次提前结束。
2. 问待办、天气或专注时，直接读本机数据并播报。问别的问题时，用对话密钥请通义千问回答，再播报。
3. 在「设置 → 智能助手语音」里选择来源：
   - **系统语音**：继续使用 Web Speech 识别和 `speechSynthesis` 播报。桌面 WebView 经常没有系统识别，这时文字输入和系统播报仍然可用。
   - **云端 CosyVoice**：用本机密钥做一次识别和 CosyVoice 播报。没有密钥或请求失败时，会退回系统语音，并在对话底部说明。
4. 云端音色可以在预置列表里选。试听按钮会读一句固定的本地提示。
5. 复刻音色：录制或上传大约 10 到 20 秒的单人清晰样本（wav、mp3、m4a 或 webm，8MB 以内），填写名称后开始复刻。成功后会自动改用这个音色播报。

麦克风和摄像头都只在你点击后打开。复刻样本和提问录音会发给当前配置的语音接口；待办等内容不会因此上传。手势画面仍留在本机。

## 两套密钥，分开保存

密钥不会进入 JSON 备份，也不要提交到仓库。已经保存在「智能助手语音」里的那把，只负责听和说，不会自动拿去聊天。

桌面版请打开设置，分别填写：

1. **对话模型**：开放问题用。保存后写到应用数据目录的 `chat-secrets.json`。也可以用环境变量 `DASHSCOPE_CHAT_API_KEY`，或仓库旁 `.env` 里的同名变量。设置页保存的优先。
2. **智能助手语音**：识别、播报、复刻用。保存后写到同目录的 `voice-secrets.json`。对应环境变量是 `DASHSCOPE_API_KEY`。

Windows 上目录是 `%APPDATA%\com.novadesk.personal`。清除对话密钥不会删除语音密钥，反过来也一样。两把都可以是同一串阿里云密钥，但要各填一次、各存一次。

浏览器里 `npm run dev` 没有这些文件，对话和语音分别放在本机 `localStorage` 的不同条目里，或使用 `VITE_DASHSCOPE_CHAT_API_KEY` 与 `VITE_DASHSCOPE_API_KEY`。带 `VITE_` 的值会被打进前端，只适合本机调试。

没有对话密钥，或对话请求失败时，助手会用中文说明原因。这时仍可以问待办、天气和专注。

接口默认是华北 2（北京）：

`https://dashscope.aliyuncs.com`

CosyVoice 的 HTTP 合成和大部分系统音色以北京为主。密钥要和地域一致。对话和语音的接口地址也分开填：各自的设置卡片里可以改，或分别使用 `DASHSCOPE_CHAT_BASE_URL` 与 `DASHSCOPE_BASE_URL`。国际站地址是 `https://dashscope-intl.aliyuncs.com`。部分音色只在北京提供，换地域后如果播报失败，换一个音色或改回北京。

变量名见仓库根目录的 `.env.example`。把该文件复制为 `.env` 后再填写。

## 当前接入的接口

云端供应商是阿里云百炼 DashScope，调用的是公开 HTTP 接口：

| 用途 | 模型 | 路径 | 用哪套密钥 |
| --- | --- | --- | --- |
| 聊天 | `qwen-plus` | `/compatible-mode/v1/chat/completions` | 对话 |
| 一次识别 | `qwen3-asr-flash` | `/api/v1/services/aigc/multimodal-generation/generation` | 语音 |
| 播报 | `cosyvoice-v3-flash` | `/api/v1/services/audio/tts/SpeechSynthesizer` | 语音 |
| 复刻 | `voice-enrollment`，目标模型同上 | `/api/v1/services/audio/tts/customization` | 语音 |

复刻请求使用样本的 Data URI，前缀只保留英文字母和数字。返回的 `voice_id` 存在本机设置里，下次播报把它当作 `voice`。预置音色包括龙安洋、龙安欢、龙安温、龙安朗、龙小淳、龙安昀、龙婉和龙安智，都对应 `cosyvoice-v3-flash`。

桌面版由 Tauri 命令代发这些请求，避免 WebView 跨域，并在下载合成音频时去掉密钥。浏览器调试直接 `fetch`，若被跨域拦截，请改用桌面版。

## 没有接上、但可以以后加的供应商

设置里的来源目前是「系统」和「DashScope」。换供应商时沿这个开关加，不必改回答逻辑。

- Azure Speech：识别、神经语音，以及 Custom Neural Voice 一类的定制音色。
- 火山引擎 / 豆包语音：也提供短样本声音复刻。
- OpenAI 语音：转写和 `gpt-4o-mini-tts` 播报。它没有与 CosyVoice `voice-enrollment` 相同的复刻接口。

这些都还没有写进代码。
