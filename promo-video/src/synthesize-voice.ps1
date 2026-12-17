param(
  [string]$Voice = "Microsoft Kangkang",
  [int]$Rate = 3,
  [string]$OutputDirectory = (Join-Path $PSScriptRoot "..\audio\voice")
)

# Legacy SAPI fallback for fully offline machines. The default build uses
# synthesize_voice_edge.py (zh-CN-XiaoxiaoNeural) for a natural promo voice.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

# Narration is kept mostly Chinese so the offline voice reads it naturally.
$script:Lines = [ordered]@{
  "s01-hook" = "还在对着一整屏英文模组发愁？现在，一键把它变成中文。"
  "s02-reveal" = "这就是 Deadlock 模组管理器一键汉化工具。一个程序，三步搞定。"
  "s03-static" = "六千六百四十一条界面文案，全部补齐。菜单、设置、提示，一眼就懂。"
  "s04-safe" = "自动识别安装位置，校验文件完整性。一键安装，原版自动备份；不满意，随时一键恢复。"
  "s05-ai" = "真正的重头戏，是 AI 实时汉化。模组标题、简介、更新日志，动态英文一出现，就自动变成自然中文。"
  "s06-models" = "不绑死一个模型。国内外主流大模型，按需选择；还能自动获取模型列表，或手动填写模型编号。"
  "s07-free" = "想用免费模型？云端免费模型仍需对应平台的密钥；不想配置，也能保留完整静态中文。本机部署的大模型，还能完全在电脑上运行，不用填密钥。"
  "s08-control" = "密钥只存在你的电脑里。翻译并发，一到八路可调；速度与稳定，由你掌握。"
  "s09-cta" = "适用官方二点三点零版本。下载一键工具，让你的模组世界，从此没有语言门槛。"
}

$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
  48000,
  [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
  [System.Speech.AudioFormat.AudioChannel]::Mono
)
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice($Voice)
$synth.Rate = $Rate
$synth.Volume = 100

$durations = [ordered]@{}
foreach ($entry in $script:Lines.GetEnumerator()) {
  $path = Join-Path $OutputDirectory ($entry.Key + ".wav")
  $synth.SetOutputToWaveFile($path, $format)
  $synth.Speak($entry.Value)
  $synth.SetOutputToNull()

  $stream = [System.IO.File]::OpenRead($path)
  $reader = New-Object System.IO.BinaryReader($stream)
  try {
    $stream.Seek(28, [System.IO.SeekOrigin]::Begin) | Out-Null
    $byteRate = $reader.ReadInt32()
    # Desktop SAPI writes a 46-byte PCM header (including the extra cbSize field).
    $seconds = ($stream.Length - 46) / $byteRate
  } finally {
    $reader.Dispose()
    $stream.Dispose()
  }
  $durations[$entry.Key] = [Math]::Round($seconds, 3)
  Write-Output ("{0}: {1:N3}s" -f $entry.Key, $seconds)
}
$synth.Dispose()
$durations | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $OutputDirectory "durations.json")
