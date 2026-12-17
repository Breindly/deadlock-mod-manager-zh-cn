# Deadlock Mod Manager 简体中文增强版（非官方）

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE.md)
[![Upstream](https://img.shields.io/badge/Upstream-deadlock--mod--manager-181717?logo=github)](https://github.com/deadlock-mod-manager/deadlock-mod-manager)
[![Version](https://img.shields.io/badge/Version-2.3.0-4f7cff.svg)](#)
[![Release](https://img.shields.io/github/v/release/Breindly/deadlock-mod-manager-zh-cn?display_name=tag&color=35e5ff)](https://github.com/Breindly/deadlock-mod-manager-zh-cn/releases/latest)

> [!IMPORTANT]
> **这是非官方社区增强分支，不是 Deadlock Mod Manager 官方发行版。**
>
> 本项目基于上游开源项目 [deadlock-mod-manager/deadlock-mod-manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager) 的 **2.3.0** 源码，按照 **GPL-3.0** 增加完整简体中文本地化、AI 实时翻译、多模型提供商和一键汉化工具。
>
> 上游原作者与贡献者保留全部权利；本项目不冒充官方，也不代表上游团队立场。官方英文原版 README 已保留为 [README.upstream.en.md](README.upstream.en.md)。

![Deadlock Mod Manager 一键汉化工具宣传封面](promo-video/交付/封面_B站16比9.png)

## 项目简介

Deadlock Mod Manager 是一款面向 Valve 游戏 Deadlock 的模组管理器，原本使用 Tauri、React、TypeScript 与 Rust 构建。

这个分支重点解决中文玩家最常遇到的两个问题：

1. 界面里还有大量英文文案；
2. 模组标题、简介、更新日志、通知、日期等动态内容仍然是英文。

为此，本项目同时提供**完整简体中文语言包**、**可选 AI 实时翻译**，以及方便普通 Windows 用户使用的**一键汉化工具**。

## 主要特性

### 1. 完整简体中文界面

- 简体中文语言包覆盖 **6,641 / 6,641** 个界面文案键。
- 保留上游原有中文译文，并补齐缺失键。
- 校验占位符、HTML 实体、网址、换行、列表标记等技术片段，避免翻译破坏界面结构。
- 静态中文无需任何 API 密钥、无需联网、无需大模型即可使用。

### 2. AI 实时汉化

- 动态英文出现时自动翻译成自然简体中文。
- 覆盖模组标题、简介、更新日志、通知、动态日期、提示等可见内容。
- 默认服务为 **OpenCode Go**，默认模型为 **`deepseek-v4.1-flash`**，但不再写死提供商或模型。
- 已翻译内容缓存在本机，后续打开相同文本无需重复请求。
- 可临时切换“显示原文 / 显示译文”，也可以关闭总开关。
- 品牌名、作者昵称、命令、网址、文件路径、代码、输入框和技术标识符会被有意保留。

### 3. 多模型提供商与模型选择

在 **设置 → 应用程序 → 语言设置 → AI 实时汉化 → 模型提供商** 中，可以添加、编辑、切换或删除提供商。

| 提供商 | 默认示例模型 | 接入说明 |
| --- | --- | --- |
| OpenCode Go | `deepseek-v4.1-flash` | 使用自己的 OpenCode Go 密钥与额度 |
| DeepSeek 官方 | `deepseek-flash`、`deepseek-v4-pro` | 使用 DeepSeek 开放平台密钥 |
| 智谱 BigModel | `glm-4.7-flash`、`glm-4.5-flash`、`glm-4-flash-250414` 等 | 含官方免费 Flash 系列，仍需智谱开放平台 API Key，可能有限流 |
| 通义千问 / 阿里云百炼 | `qwen3.8-flash`、`qwen-plus`、`qwen-max` 等 | 新人免费额度、期限与计费规则以百炼控制台为准，建议开启“用完即停” |
| 豆包 / 火山方舟 | `doubao-seed-2-1-turbo`、`doubao-seed-2-1-pro` 等 | 豆包 App 免费不等于 API 免费；需要方舟 API Key，部分模型需要接入点 ID |
| Kimi / 月之暗面 | `kimi-k3.1-pro`、`kimi-k3`、`kimi-k2.7-code` | 使用 Moonshot 开放平台 API Key |
| MiniMax | `MiniMax-M3.1-Flash`、`MiniMax-M4-Highspeed` 等 | 国内 OpenAI 兼容接口 |
| 硅基流动 SiliconFlow | `THUDM/GLM-Z1-9B-0414` 等 | 价格页当前列有免费文本模型，仍需 SiliconFlow API Key，其他模型可能收费 |
| OpenRouter | `z-ai/glm-5.3:free` 等 | 目录含 `:free` 模型，仍需 OpenRouter API Key，受限流与隐私设置影响 |
| OpenAI / Anthropic / Gemini / Groq | 各自官方模型 | 按对应官方平台规则接入 |
| Ollama | 本机已下载模型 | **完全本机运行，无需 API 密钥**，但会占用本机显存或内存 |
| 自定义接口 | 用户填写模型 ID | 支持 OpenAI 兼容 `/chat/completions` 与 Anthropic 原生 `/messages` |

模型列表、免费政策和限流规则会变化。界面支持“获取可用模型”和“手动填写模型 ID”，实际可用性以提供商返回结果为准。

### 4. 同时翻译请求数可调

- 在 AI 实时汉化设置中选择 **1–8 路并发**。
- 默认值为 **2 路**，推荐在速度与接口限流之间取平衡。
- 修改后立即作用于正在运行的翻译调度器，并自动保存在本机。
- 高并发更快，但更容易触发提供商限流；免费模型建议使用 1–2 路。

### 5. 免费模型 ≠ 免密钥

这是使用前最需要弄清楚的一点：

- **云端免费模型**通常只是免模型费或提供免费额度。平台仍然要求你注册账号并创建自己的 API Key，不能匿名调用。
- **不填云端 API Key** 时，程序不会发送无效请求，只使用完整静态简体中文。
- **Ollama 本机模式**属于 `authMode = none`，不需要 API Key 就能实时翻译，但必须先在本机安装 Ollama 并下载模型。
- 本项目不内置、不共享、不转售任何人的 API Key。

### 6. 本地密钥与隐私

- API Key 只保存在当前 Windows 用户的本地配置文件：

  ```text
  %APPDATA%\dev.stormix.deadlock-mod-manager\ai-translation.json
  ```

- 密钥不会写入源码、安装包、翻译提示词、翻译缓存或应用日志。
- 自定义提供商和模型也仅保存在本机。
- 请求会发送到你选择的模型提供商；使用第三方或云端模型时，请遵守对应平台隐私政策。
- 改版后的密码输入框使用掩码显示；`.gitignore` 与发布流程会排除本地配置、二进制、构建缓存和密钥。

## 界面预览

<p align="center">
  <img src="promo-video/captures/tool-main.png" alt="一键汉化工具界面" width="620">
</p>

宣传片 `promo-video/交付/封面_B站16比9.png` 与源码中的静态截图仅用于展示本项目工具。

## 一键汉化工具

普通 Windows 用户可以直接使用一键工具完成安装、模型配置和恢复。源码位于：

```text
community/zh-cn-toolkit/
```

工具能力：

- 自动检测 Deadlock Mod Manager 安装位置。
- 仅接受官方 2.3.0 或已知增强版哈希，防止误覆盖未知版本。
- 写入前校验内置资源，写入后再次校验 SHA-256；失败时自动还原原版。
- 自动备份官方 2.3.0 主程序。
- 填写自己的 API Key、提供商、地址与模型 ID；密钥留空且不是 Ollama 时只安装静态中文。
- 支持一键恢复官方原版并清除 AI 配置。
- 不提供任何预置密钥。

> [!NOTE]
> 公开源码仓库不提交官方原版二进制、重新编译的成品 EXE、构建缓存、工具链或 GPL 允许单独分发的第三方二进制。若需要直接运行成品，请从本仓库的 Releases 下载（如尚未提供，可按下方步骤自行构建）；官方原版请从上游官方渠道获取。

工具源码说明见 [community/zh-cn-toolkit/README.md](community/zh-cn-toolkit/README.md)，面向最终用户的说明见 [community/zh-cn-toolkit/docs/使用说明.md](community/zh-cn-toolkit/docs/使用说明.md)。

## 宣传视频源码

B 站风格宣传片同样由代码生成，不使用屏幕录制：

- HTML / CSS / JavaScript 动效逐帧渲染；
- Microsoft Edge 神经网络中文语音“晓晓”，逐场景自动调速并同步字幕；
- 程序原创 100 BPM 暖色电影感电子配乐、轻量转场与旁白自动压低；
- FFmpeg 编码 H.264 / AAC。

源码与复现步骤见 [promo-video/README.md](promo-video/README.md)。

生成物包括：

- `promo-video/交付/B站发布文案.md`
- `promo-video/交付/字幕.srt`
- `promo-video/交付/封面_B站16比9.png`
- `promo-video/交付/宣传片音频试听_新版.mp3`
- 完整 MP4 成片在具备 FFmpeg 的环境运行 `promo-video/src/build.ps1` 生成，并作为本仓库 GitHub Release 附件提供（如已发布）。

## 下载发布版

前往 **[GitHub Releases](https://github.com/Breindly/deadlock-mod-manager-zh-cn/releases/latest)** 下载：

- **`DeadlockModManager-OneClick-ZH-CN.exe`**：一键汉化工具，包含增强版资源与恢复官方原版功能，普通 Windows 用户推荐直接使用。
- **`DeadlockModManager-2.3.0-zh-CN.exe`**：已构建的简体中文增强版桌面端主程序。
- **`DeadlockModManager-Promo-1080P.mp4`、`DeadlockModManager-Audio-Preview-v2.mp3`、`Bilibili-Cover-16x9.png`、`Bilibili-Subtitles.srt`、`Bilibili-Post.md`**：B 站宣传片新版音轨、单独音频试听、封面、字幕与发布文案。
- **SHA256SUMS.txt**：发布附件完整性校验值。

发布版是未签名的非官方构建，Windows 可能提示“未知发布者”。请只从本仓库 Releases 下载，并在运行前核对 `SHA256SUMS.txt`。完整源码始终在本仓库中公开。

## 从源码运行

### 环境要求

与上游桌面端一致：

- Node.js 24.8+
- pnpm
- Bun 1.4.2+
- Rust stable
- 对应平台的 [Tauri 前置依赖](https://tauri.app/start/prerequisites/)
  - Windows：Visual Studio C++ Build Tools、WebView2
  - Linux：WebKitGTK 等

### 安装依赖并启动开发版

```bash
git clone https://github.com/Breindly/deadlock-mod-manager-zh-cn.git
cd deadlock-mod-manager-zh-cn
pnpm install
pnpm desktop:dev
```

### 常用检查

```bash
# 前端类型检查
pnpm --filter @deadlock-mods/desktop check-types

# AI 翻译前端测试
cd apps/desktop
bun test src/lib/ai-translation
cd ../..

# Rust AI 翻译测试
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib ai_translation::tests

# 前端生产构建
pnpm --filter @deadlock-mods/desktop ui:build

# 桌面端生产构建（按平台产出，具体格式由 Tauri 配置决定）
pnpm desktop:build
```

不同平台的打包和签名要求不同。上游原始文档保留在 [README.upstream.en.md](README.upstream.en.md)。

## 配置格式

桌面端使用版本 2 的本地配置。下面是结构示例，**不包含任何真实密钥**：

```json
{
  "version": 2,
  "activeProviderId": "opencode-go",
  "providers": [
    {
      "id": "opencode-go",
      "name": "OpenCode Go",
      "protocol": "openai",
      "baseUrl": "https://opencode.ai/inference/go/openai/v1",
      "apiKey": "<YOUR_API_KEY>",
      "authMode": "bearer",
      "models": ["deepseek-v4.1-flash"],
      "selectedModel": "deepseek-v4.1-flash"
    }
  ]
}
```

也支持以下认证方式：

- `bearer`：`Authorization: Bearer ...`
- `x-api-key`：`x-api-key: ...`
- `api-key`：`api-key: ...`
- `none`：不发认证头，用于 Ollama 或本机免认证接口

支持协议：

- `openai`：自动补全 `/chat/completions`，模型接口为 `/models`
- `anthropic`：自动补全 `/messages`，带 `anthropic-version: 2023-06-01`

## 关键源码位置

| 路径 | 作用 |
| --- | --- |
| `apps/desktop/src/lib/ai-translation/providers.ts` | 国内外模型提供商、模型列表、免费与密钥说明 |
| `apps/desktop/src/lib/ai-translation/settings.ts` | 并发数设置校验、持久化 |
| `apps/desktop/src/lib/ai-translation/dom-translator.ts` | 动态 DOM 扫描、批处理、可调并发、重试与缓存 |
| `apps/desktop/src/lib/ai-translation/controller.ts` | 运行时状态、提供商切换、设置协调 |
| `apps/desktop/src/lib/ai-translation/text-utils.ts` | 文本筛选、规范化与本地缓存 |
| `apps/desktop/src/components/settings/ai-translation-settings.tsx` | AI 实时汉化设置与模型提供商界面 |
| `apps/desktop/src-tauri/src/commands/ai_translation.rs` | Rust 后端、OpenAI/Anthropic 请求、模型发现、本地配置 |
| `apps/desktop/src/locales/zh-CN.json` | 完整简体中文语言包 |
| `community/zh-cn-toolkit/` | C# 一键汉化工具源码、安装/恢复脚本与静态翻译辅助脚本 |
| `promo-video/` | 代码生成宣传片的全部源码与素材 |

## 原理简述

1. `DomTranslator` 观察可见 DOM 文本与 `title` / `placeholder`，过滤代码、路径、URL、输入框与技术标识符。
2. 文本按批大小与字符上限聚合，最多同时发送所设置的 1–8 个批次。
3. Rust 后端根据当前提供商的协议与认证方式，把批次发送到 `/chat/completions` 或 `/messages`。
4. 模型返回 JSON 映射，后端校验并归一化；前端将译文安全地应用到原文本节点，并写入本机缓存。
5. 失败批次进入退避与重试；状态栏展示就绪、翻译中、已翻译数量或错误信息。

## 兼容性、边界与已知限制

- 本项目只针对 **Deadlock Mod Manager 2.3.0**。上游后续版本可能需要重新适配。
- 官方自动更新可能覆盖增强版程序；请保留恢复方式，或重新构建。
- 修改版若未使用上游官方签名证书，Windows 可能显示“未知发布者”；请只从你信任的发布页下载。
- AI 实时翻译依赖模型与网络，离线时只能使用静态简体中文。
- 模型可能按原样保留专有名词、角色名或技术标识符；这是有意设计。
- 云端模型名称、免费额度、价格与可用性以各平台为准。
- 本项目未对全部上游模组管理功能进行独立安全审计，也不对第三方模型输出承担准确性保证。

## 上游、许可与署名

### 上游项目

- 仓库：[deadlock-mod-manager/deadlock-mod-manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager)
- 文档：[docs.deadlockmods.app](https://docs.deadlockmods.app/)
- 原作者与贡献者：详见上游 Git 历史与 [README.upstream.en.md](README.upstream.en.md)

### 本分支新增

- 完整简体中文补全与校验；
- AI 实时翻译及本地缓存；
- OpenAI / Anthropic 多提供商协议支持；
- 中国大陆与世界主流模型预设、模型发现与手动模型 ID；
- 1–8 路可调并发；
- Ollama 本机免密钥接入；
- C# 一键汉化与恢复工具；
- 代码生成的宣传片、字幕、配乐与封面；
- 中文文档与发布准备。

### 许可证

本项目遵循上游的 **GNU General Public License v3.0**，完整条款见 [LICENSE.md](LICENSE.md)。

你可以依照 GPL-3.0 使用、研究、修改和再分发本项目；分发衍生作品时须保留许可证、版权与署名，并按 GPL 要求提供对应源码。

## 参与贡献

欢迎提交 Issue 与 Pull Request：

- 新增或更新模型提供商时要注明官方来源与免费/计费规则；
- 不要提交任何真实 API Key；
- 不要提交官方原版二进制、个人配置、构建缓存或未获授权的素材；
- UI 或行为改动请附测试结果与截图；
- 涉及上游通用功能的修复，也欢迎优先回馈上游项目。

## 安全披露

如果发现密钥泄露、命令执行、路径穿越、敏感日志或翻译内容注入等问题，请先通过 GitHub Security Advisory 私下联系维护者，不要直接公开利用细节或真实密钥。
