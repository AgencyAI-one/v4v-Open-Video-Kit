$ErrorActionPreference = 'Stop'
for ($attempt = 1; $attempt -le 3; $attempt++) {
  & choco install ffmpeg --no-progress -y
  $installerExit = $LASTEXITCODE
  $encoder = Get-Command ffmpeg -CommandType Application -ErrorAction SilentlyContinue
  $probe = Get-Command ffprobe -CommandType Application -ErrorAction SilentlyContinue
  if ($encoder -and $probe) {
    & $encoder.Source -version
    if ($LASTEXITCODE -ne 0) { throw 'Installed FFmpeg cannot run.' }
    & $probe.Source -version
    if ($LASTEXITCODE -ne 0) { throw 'Installed FFprobe cannot run.' }
    return
  }
  if ($attempt -eq 3) { throw "FFmpeg/FFprobe are missing after three install attempts (last installer exit $installerExit)." }
  Write-Warning "FFmpeg feed/install unavailable (exit $installerExit); retrying attempt $($attempt + 1) of 3."
  Start-Sleep -Seconds 5
}
