# 一键汉化工具源码

本目录包含 Windows 桌面端 **Deadlock Mod Manager 一键汉化工具** 的 C# 源码，以及安装、恢复和静态语言包辅助脚本。

> 本目录只包含源码。官方原版程序、重新编译后的增强版 EXE、资源压缩包与第三方工具链均未提交到 Git。

## 目录

```text
zh-cn-toolkit/
├─ one-click-tool/Program.cs        WinForms 单文件工具源码
├─ tools/install-local.ps1          校验哈希并安装增强版
├─ tools/restore-original.ps1       恢复官方原版并清理 AI 配置
├─ Install-Zh-CN-AI.cmd             一键重装入口
├─ Restore-Original.cmd             一键恢复入口
├─ release-manifest.example.json    本地构建目录结构示例
├─ scripts/translate-zh-cn.mjs      静态语言包补全辅助脚本
└─ docs/使用说明.md                 面向最终用户的完整说明
```

## 工具功能

- 自动定位 Deadlock Mod Manager 2.3.0。
- 只允许官方原版或已知增强版 SHA-256，避免覆盖未知版本。
- 内置原版与增强版 gzip 资源，运行前校验资源哈希，写入后再次校验目标哈希。
- 安装成功后把当前用户 AI 配置写入 `%APPDATA%\dev.stormix.deadlock-mod-manager\ai-translation.json`。
- 支持 OpenCode Go、DeepSeek、智谱、通义千问、豆包、MiniMax、Kimi、Silicon Flow、OpenRouter、OpenAI、Anthropic、Gemini、Groq、Ollama 与自定义接口。
- 云端提供商密钥留空时清除旧 AI 配置并关闭实时翻译，只保留完整静态中文。
- Ollama 使用 `authMode = none`，密钥可留空，但必须填写本机已有模型 ID。
- 恢复官方原版时同时删除本机 AI 配置。

## 自行构建

工具源码使用 .NET Framework 自带的 C# 编译器即可构建，不需要 Visual Studio 项目文件。

准备以下本地文件（它们不会也不应提交到仓库）：

```text
one-click-tool/build/DeadlockModManager.Localized.exe.gz
one-click-tool/build/DeadlockModManager.Original.exe.gz
source/apps/desktop/src-tauri/icons/icon.ico
```

- `Original.exe.gz`：你自己合法取得的官方 Deadlock Mod Manager 2.3.0 主程序的 gzip。
- `Localized.exe.gz`：使用本仓库源码重新编译的增强版主程序的 gzip。
- `Program.cs` 内的 `OriginalHash` 与 `KnownLegacyLocalizedHashes` 需与你实际使用的哈希一致；哈希不同则必须更新，否则工具会安全拒绝安装。

示例编译命令（在仓库根目录执行，路径按实际位置调整）：

```powershell
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /target:winexe /optimize+ /platform:anycpu `
  "/out:DeadlockModManager一键汉化工具.exe" `
  "/win32icon:apps\desktop\src-tauri\icons\icon.ico" `
  "/resource:DeadlockModManager.Localized.exe.gz,DeadlockModManager.Localized.exe.gz" `
  "/resource:DeadlockModManager.Original.exe.gz,DeadlockModManager.Original.exe.gz" `
  /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll `
  community\zh-cn-toolkit\one-click-tool\Program.cs
```

安装脚本会读取同目录根部的 `release-manifest.json`。可复制示例文件并按你的构建哈希与实际安装路径修改。

## 静态语言包辅助脚本

`scripts/translate-zh-cn.mjs` 用于在本地用 OpenCode Go 补齐上游新增的静态语言键：

```powershell
$env:OPENCODE_API_KEY = "你的密钥"
node community\zh-cn-toolkit\scripts\translate-zh-cn.mjs
```

- 仅从环境变量读取密钥。
- 只处理缺失或空白的静态中文键，保留已有译文。
- 校验占位符、标签、网址与换行。
- 缓存与备份位于 `community/zh-cn-toolkit/.translation-cache/`。
- 运行时 AI 翻译不依赖这个脚本。

本仓库不附带任何 API 密钥、官方原版程序或预编译工具成品。
