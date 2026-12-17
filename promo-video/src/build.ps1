param(
  [string]$FFmpegPath = "",
  [string]$TtsProxy = "",
  [switch]$SkipFrames,
  [switch]$SkipVideo,
  [switch]$SkipAudio
)

$ErrorActionPreference = "Stop"
$srcDir = $PSScriptRoot
$promoRoot = Split-Path -Parent $srcDir
$repoRoot = Split-Path -Parent $promoRoot
Set-Location $repoRoot

$node = (Get-Command node -ErrorAction Stop).Source
$python = (Get-Command python -ErrorAction Stop).Source
$timeline = Get-Content -Raw -Encoding UTF8 (Join-Path $srcDir "timeline.json") | ConvertFrom-Json
$totalFrames = [int][Math]::Round([double]$timeline.totalDuration * [int]$timeline.fps)
$deliveryDir = Join-Path $promoRoot "交付"
$framesDir = Join-Path $promoRoot "frames"
New-Item -ItemType Directory -Force -Path $deliveryDir, $framesDir | Out-Null

if (-not $SkipAudio) {
  Write-Host "[1/5] 合成 Microsoft Edge 神经网络中文旁白…" -ForegroundColor Cyan
  $ttsArgs = @(
    (Join-Path $srcDir "synthesize_voice_edge.py"),
    "--voice", "zh-CN-XiaoxiaoNeural",
    "--rate", "15",
    "--pitch", "0"
  )
  if ($TtsProxy) { $ttsArgs += @("--proxy", $TtsProxy) }
  if ($FFmpegPath) { $ttsArgs += @("--ffmpeg", $FFmpegPath) }
  & $python @ttsArgs
  if ($LASTEXITCODE -ne 0) { throw "Voice synthesis failed" }

  Write-Host "[2/5] 合成原创背景音乐、混音并生成字幕…" -ForegroundColor Cyan
  & $node (Join-Path $srcDir "build-audio.cjs")
  if ($LASTEXITCODE -ne 0) { throw "Audio build failed" }
}

if (-not $SkipFrames) {
  Write-Host "[3/5] 逐帧渲染 $totalFrames 帧（6 个独立无头浏览器进程）…" -ForegroundColor Cyan
  Get-ChildItem -LiteralPath $framesDir -Filter "frame-*.jpg" -File -ErrorAction SilentlyContinue | Remove-Item -Force
  $workerCount = 6
  $chunk = [int][Math]::Ceiling($totalFrames / $workerCount)
  $jobs = @()
  for ($i = 0; $i -lt $workerCount; $i++) {
    $startFrame = $i * $chunk
    if ($startFrame -ge $totalFrames) { break }
    $endFrame = [Math]::Min($totalFrames, $startFrame + $chunk)
    $outLog = Join-Path $promoRoot "render-$i.out.log"
    $errLog = Join-Path $promoRoot "render-$i.err.log"
    $process = Start-Process -FilePath $node -ArgumentList @(
      (Join-Path $srcDir "render.cjs"),
      "--mode", "frames",
      "--workers", "1",
      "--start", "$startFrame",
      "--end", "$endFrame"
    ) -WorkingDirectory $repoRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    $jobs += [pscustomobject]@{ Index = $i; Process = $process; Log = $outLog; ErrorLog = $errLog }
  }
  foreach ($job in $jobs) {
    $job.Process.WaitForExit()
    if ($job.Process.ExitCode -ne 0) {
      if (Test-Path $job.ErrorLog) { Get-Content $job.ErrorLog -Tail 30 }
      throw "Frame render job $($job.Index) failed"
    }
    Write-Host "  - job $($job.Index): $(Get-Content $job.Log -Tail 1)"
  }
  $rendered = (Get-ChildItem -LiteralPath $framesDir -Filter "frame-*.jpg" -File | Measure-Object).Count
  if ($rendered -ne $totalFrames) { throw "Expected $totalFrames frames, got $rendered" }
}

if (-not $FFmpegPath) {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "oopz\ffmpeg.exe"),
    "C:\MOZA\bin\ffmpeg.exe"
  )
  $ffmpegCommand = Get-Command ffmpeg -ErrorAction SilentlyContinue
  if ($ffmpegCommand) { $candidates = @($ffmpegCommand.Source) + $candidates }
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) {
      $probe = & $candidate -hide_banner -encoders 2>&1 | Out-String
      if ($probe -match "libx264" -and $probe -match "\baac\b") {
        $FFmpegPath = $candidate
        break
      }
    }
  }
}
if (-not $SkipVideo) {
  if (-not $FFmpegPath -or -not (Test-Path -LiteralPath $FFmpegPath)) {
    throw "No FFmpeg with libx264 + AAC found. Pass -FFmpegPath explicitly."
  }
  Write-Host "[4/5] 编码 H.264 / AAC 成片…" -ForegroundColor Cyan
  $output = Join-Path $deliveryDir "Deadlock一键汉化工具_B站宣传片_1080P.mp4"
  $filter = "[1:a]highpass=f=70,equalizer=f=260:t=q:w=0.9:g=-1.0,equalizer=f=3000:t=q:w=0.9:g=1.2,equalizer=f=9000:t=q:w=0.8:g=0.7,loudnorm=I=-14:TP=-1.5:LRA=7:linear=true,aresample=48000,alimiter=limit=0.92:attack=5:release=50[a]"
  & $FFmpegPath -y -hide_banner -loglevel warning -stats -stats_period 10 `
    -framerate 30 -start_number 0 -i (Join-Path $framesDir "frame-%05d.jpg") `
    -i (Join-Path $promoRoot "audio\mix.wav") `
    -filter_complex $filter -map "0:v:0" -map "[a]" `
    -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -level 4.2 `
    -r 30 -g 60 -bf 2 -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest `
    -metadata "title=Deadlock Mod Manager 一键汉化工具 · 1080P 宣传片" `
    -metadata "comment=Code-rendered motion graphics for Bilibili; original procedural score and neural Mandarin narration." `
    $output
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg encode failed" }
}

Write-Host "[5/5] 生成 B 站封面…" -ForegroundColor Cyan
& $node (Join-Path $srcDir "render.cjs") --mode cover
if ($LASTEXITCODE -ne 0) { throw "Cover render failed" }
Write-Host "完成。交付目录：$deliveryDir" -ForegroundColor Green
