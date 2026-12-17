# 代码生成宣传片

本目录是 Deadlock Mod Manager 一键汉化工具的宣传片源码。成片不使用屏幕录制，全部画面由代码逐帧渲染。

## 已提交到仓库的内容

- `src/template.html`、`src/styles.css`、`src/animation.js`：9 个场景的 HTML / CSS / JavaScript 动效
- `src/timeline.json`：70.8 秒时间线、旁白文本与 27 条字幕
- `src/render.cjs`：使用 Edge 无头模式逐帧截图
- `src/synthesize_voice_edge.py`：Microsoft Edge 神经网络中文语音“晓晓”，逐场景自动调速
- `src/synthesize-voice.ps1`：仅作完全离线环境的旧 SAPI 后备脚本
- `src/build-audio.cjs`：暖色电影感电子配乐、神经旁白混音与 SRT 字幕生成
- `src/build.ps1`：一键重建脚本
- `captures/tool-main.png`：工具真实界面静态图，仅用于展示
- `交付/封面_B站16比9.png`：1920×1080 B 站封面
- `交付/字幕.srt`：独立字幕
- `交付/B站发布文案.md`：标题、简介、标签与投稿建议

下列生成物体积较大，不纳入 Git，历史版本可在 GitHub Releases 获取，或按本文重新生成：

- `交付/Deadlock一键汉化工具_B站宣传片_1080P.mp4`
- `交付/宣传片音频试听_新版.mp3`：新版音轨单独试听
- `audio/` 中的 WAV 与混音文件
- `frames/` 中的 2,124 张逐帧图
- `preview/` 预览图

## 成片规格

- 时长：70.8 秒
- 画面：1920×1080，16:9，30 fps
- 视频：H.264 High，yuv420p，CRF 18
- 音频：AAC-LC，48 kHz，双声道，约 256 kbps
- 封装：MP4 faststart
- 字幕：画面内烧录 + 独立 SRT

## 重新生成

在仓库根目录执行：

```powershell
pwsh -NoProfile -File promo-video\src\build.ps1
```

只生成旁白、配乐、混音和字幕：

```powershell
pwsh -NoProfile -File promo-video\src\build.ps1 -SkipFrames -SkipVideo
```

只渲染预览帧：

```powershell
node promo-video\src\render.cjs --mode preview --times "3.2,16.6,33.2,50.0,66.4"
```

只渲染封面：

```powershell
node promo-video\src\render.cjs --mode cover
```

指定 FFmpeg 路径：

```powershell
pwsh -NoProfile -File promo-video\src\build.ps1 -FFmpegPath "C:\ffmpeg\bin\ffmpeg.exe"
```

仅使用代理合成在线神经旁白（代理地址由命令行临时传入，不写入仓库）：

```powershell
pwsh -NoProfile -File promo-video\src\build.ps1 -TtsProxy "http://127.0.0.1:7897"
```

## 环境要求

- Windows 10/11
- Microsoft Edge
- Node.js
- Python 3.10+ 与 `edge-tts`：`python -m pip install edge-tts`
- 合成神经旁白时需要网络；只有使用旧 SAPI 后备方案才要求完全离线
- 已执行 `pnpm install`，从依赖中解析 `puppeteer-core`
- FFmpeg 需要同时包含 `libx264` 与 AAC 编码器

脚本默认在仓库的 `node_modules/.pnpm` 中查找 `puppeteer-core@24.43.1`。如果依赖版本升级，请同步修改 `src/render.cjs` 中的包路径。

## 制作说明

- **画面**：所有卡片、粒子、扫描光束、模型列表、并发调节、转场均由代码计算，同一个时间点可确定性重放。
- **旁白**：v2 使用 `zh-CN-XiaoxiaoNeural` 自然女声，根据每段长度与可用时长自动微调语速，并把真实时长写回时间线；字幕随之同步。
- **音乐**：v2 改为 100 BPM 暖色电影感电子乐，使用柔和 detune 暖垫、稀疏玻璃钟琴与立体回声、暖低音、半拍软鼓与轻量空气转场。纯代码合成，不使用第三方音乐或采样。
- **母带**：旁白做高通、轻度去浑浊与临场感增强，背景音乐随旁白压低约 10 dB，再经 EBU R128 与峰值限制输出 AAC。
- **隐私**：工具截图中的 API 密钥输入框为空，不包含任何真实密钥。

## 许可证

宣传片源码使用 JavaScript / HTML / CSS 实现，随仓库整体遵循 GPL-3.0；工具界面截图与上游项目名称、商标归各自权利人所有。发布视频时请保持“非官方增强工具、仅适配 2.3.0”的说明。
