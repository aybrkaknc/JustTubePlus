$ErrorActionPreference = 'Stop'
$id = '__ID__'
$name = 'com.justtubeplus.helper'
$folder = Join-Path $env:LOCALAPPDATA 'JustTubePlus'
$utf8 = New-Object Text.UTF8Encoding($false)

Write-Host 'JustTubePlus: download helper setup' -ForegroundColor Cyan
New-Item -ItemType Directory -Force $folder | Out-Null

# Windows PowerShell needs the mark to read UTF-8.
$helper = @'
__HOST__
'@
[IO.File]::WriteAllText("$folder\host.ps1", $helper, (New-Object Text.UTF8Encoding($true)))
[IO.File]::WriteAllText("$folder\host.bat", "@echo off`r`npowershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File `"%~dp0host.ps1`"`r`n", [Text.Encoding]::ASCII)

# Tell the browsers about it. Copies of the extension added earlier keep access.
$firefox = $id -match '@'
$key = if ($firefox) { 'allowed_extensions' } else { 'allowed_origins' }
$entry = if ($firefox) { $id } else { "chrome-extension://$id/" }
$manifest = Join-Path $folder $(if ($firefox) { 'firefox.json' } else { 'chrome.json' })
$allowed = @($entry)
if (Test-Path $manifest) { $allowed += @((Get-Content $manifest -Raw | ConvertFrom-Json).$key) }
$data = [ordered]@{ name = $name; description = 'JustTubePlus download helper'; path = "$folder\host.bat"; type = 'stdio' }
$data[$key] = @($allowed | Select-Object -Unique)
[IO.File]::WriteAllText($manifest, (ConvertTo-Json $data), $utf8)

$browsers = if ($firefox) { 'HKCU:\Software\Mozilla' } else { 'HKCU:\Software\Google\Chrome', 'HKCU:\Software\Microsoft\Edge', 'HKCU:\Software\Chromium', 'HKCU:\Software\BraveSoftware\Brave-Browser' }
foreach ($browser in $browsers) {
    New-Item -Force "$browser\NativeMessagingHosts\$name" | Out-Null
    Set-ItemProperty "$browser\NativeMessagingHosts\$name" -Name '(default)' -Value $manifest
}

$remove = @'
@echo off
for %%K in ("Google\Chrome" "Microsoft\Edge" "Chromium" "BraveSoftware\Brave-Browser" "Mozilla") do reg delete "HKCU\Software\%%~K\NativeMessagingHosts\com.justtubeplus.helper" /f >nul 2>&1
echo JustTubePlus helper removed. yt-dlp, ffmpeg and deno stay installed.
pause
rmdir /s /q "%LOCALAPPDATA%\JustTubePlus"
'@
[IO.File]::WriteAllText("$folder\uninstall.bat", ($remove -replace "`r?`n", "`r`n"), [Text.Encoding]::ASCII)

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host 'winget not found. Install "App Installer" from the Microsoft Store, then run this again.' -ForegroundColor Red
    return
}
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
foreach ($tool in @('yt-dlp', 'yt-dlp.yt-dlp'), @('ffmpeg', 'Gyan.FFmpeg'), @('deno', 'DenoLand.Deno')) {
    $command, $package = $tool
    if (Get-Command $command -CommandType Application -ErrorAction SilentlyContinue) {
        Write-Host "$command is already installed."
        continue
    }
    Write-Host "Installing $command ..."
    winget install --id $package --exact --accept-source-agreements --accept-package-agreements
}
Write-Host ''
Write-Host 'Done. Go back to YouTube and press Download.' -ForegroundColor Green
Write-Host "To remove the helper later: $folder\uninstall.bat"
