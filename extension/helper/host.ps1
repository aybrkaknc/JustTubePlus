# JustTubePlus download helper: a native messaging host.
#
# The browser starts it with one request on stdin and reads replies on stdout,
# each a 4-byte length and then JSON. Requests: check, setup, download, reveal.
# Closing stdin cancels the download.
#
# Nothing from the request goes into a command line except a checked video ID
# and values from fixed lists.

$ErrorActionPreference = 'Stop'
$HelperVersion = 2 # content/download.js asks for an update when it's older.
$Saved = "$env:LOCALAPPDATA\JustTubePlus\downloads.log" # What reveal may show.
$utf8 = New-Object Text.UTF8Encoding($false)
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()
# winget may have added tools after the browser started.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + "$env:LOCALAPPDATA\Microsoft\WinGet\Links"

function Send-Message($data) {
    $bytes = $utf8.GetBytes((ConvertTo-Json $data -Compress))
    $stdout.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
    $stdout.Write($bytes, 0, $bytes.Length)
    $stdout.Flush()
}

function Read-Bytes($count) {
    $buffer = New-Object byte[] $count
    $at = 0
    while ($at -lt $count) {
        $n = $stdin.Read($buffer, $at, $count - $at)
        if ($n -le 0) { exit }
        $at += $n
    }
    return , $buffer
}

function Find-Tool($name) {
    $found = Get-Command "$name.exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.Source }
    return $null
}

# One argument for a Windows command line.
function Format-Argument([string]$value) {
    if ($value -notmatch '[\s"]' -and $value) { return $value }
    $value = $value -replace '(\\*)"', '$1$1\"'
    $value = $value -replace '(\\+)$', '$1$1'
    return '"' + $value + '"'
}

function Start-Tool($path, [string[]]$arguments) {
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $path
    $info.Arguments = ($arguments | ForEach-Object { Format-Argument $_ }) -join ' '
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = $utf8
    $info.StandardErrorEncoding = $utf8
    $process = [Diagnostics.Process]::Start($info)
    $process.StandardInput.Close()
    return $process
}

# Runs a tool, handing each output line to $onLine. Ends everything if the
# browser closes stdin.
function Invoke-Tool($path, [string[]]$arguments, [scriptblock]$onLine, [scriptblock]$onCancel) {
    $process = Start-Tool $path $arguments
    $errors = $process.StandardError.ReadToEndAsync()
    $line = $process.StandardOutput.ReadLineAsync()
    while ($true) {
        if ($script:closed.IsCompleted) {
            & "$env:SystemRoot\System32\taskkill.exe" /T /F /PID $process.Id | Out-Null
            if ($onCancel) {
                $null = $process.WaitForExit(5000)
                & $onCancel
            }
            exit
        }
        if (-not $line.Wait(200)) { continue }
        if ($null -eq $line.Result) { break }
        & $onLine $line.Result
        $line = $process.StandardOutput.ReadLineAsync()
    }
    $process.WaitForExit()
    return @{ code = $process.ExitCode; errors = $errors.Result }
}

function Get-Tools {
    $yt = Find-Tool 'yt-dlp'
    $version = $null
    if ($yt) {
        $process = Start-Tool $yt @('--version')
        $version = $process.StandardOutput.ReadToEnd().Trim()
        $process.WaitForExit()
    }
    return @{ type = 'check'; helper = $HelperVersion; version = $version; ffmpeg = [bool](Find-Tool 'ffmpeg'); deno = [bool](Find-Tool 'deno') }
}

function Install-Tools {
    $winget = Find-Tool 'winget'
    if (-not $winget) { throw 'winget is missing' }
    $flags = '--exact', '--silent', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'
    foreach ($tool in @('yt-dlp', 'yt-dlp.yt-dlp'), @('ffmpeg', 'Gyan.FFmpeg'), @('deno', 'DenoLand.Deno')) {
        $name, $id = $tool
        $there = Find-Tool $name
        # Only yt-dlp needs to stay new: YouTube keeps changing.
        if ($there -and $name -ne 'yt-dlp') { continue }
        Send-Message @{ type = 'installing'; tool = $id }
        $verb = if ($there) { 'upgrade' } else { 'install' }
        $null = Invoke-Tool $winget (@($verb, '--id', $id) + $flags) { }
    }
}

function Save-Video($request) {
    if ($request.id -cnotmatch '^[A-Za-z0-9_-]{11}$') { throw 'bad video id' }
    if (@('video', 'audio') -cnotcontains $request.kind) { throw 'bad kind' }
    if (@('best', '1080', '720', '480') -cnotcontains $request.quality) { throw 'bad quality' }

    $yt = Find-Tool 'yt-dlp'
    $ffmpeg = Find-Tool 'ffmpeg'
    if (-not $yt -or -not $ffmpeg) { Send-Message @{ type = 'error'; code = 'tools' }; return }

    $folder = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
    $url = "https://www.youtube.com/watch?v=$($request.id)"
    $common = @('--ignore-config', '--no-playlist', '--windows-filenames', '--encoding', 'utf-8', '--ffmpeg-location', (Split-Path $ffmpeg), '-P', $folder, '-o', '%(channel,uploader)s - %(title).150B.%(ext)s')
    $deno = Find-Tool 'deno'
    if ($deno) { $common += @('--js-runtimes', "deno:$deno") }

    $arguments = $common + @('--newline', '--no-overwrites', '--embed-thumbnail', '--embed-metadata', '--embed-chapters', '--progress', '--no-quiet',
        '--progress-template', 'download:JT|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
        '--print', 'before_dl:JTNAME|%(filename)s', '--print', 'after_move:JTFILE|%(filepath)s', '--no-simulate')
    if ($request.kind -ceq 'audio') {
        $arguments += @('-x', '--audio-format', 'mp3', '--audio-quality', '0')
    } else {
        $sort = if ($request.quality -ceq 'best') { 'res,fps,vcodec:h264,acodec:m4a' } else { "res:$($request.quality),vcodec:h264,acodec:m4a" }
        $arguments += @('-f', 'bv*+ba/b', '-S', $sort, '--merge-output-format', 'mp4', '--remux-video', 'mp4')
    }

    $state = @{ file = $null; part = $null; already = $false; sent = [Diagnostics.Stopwatch]::StartNew() }
    $started = (Get-Date).AddSeconds(-2)
    $result = Invoke-Tool $yt ($arguments + $url) {
        param($text)
        if ($text.StartsWith('JT|')) {
            if ($state.sent.ElapsedMilliseconds -lt 300) { return }
            $state.sent.Restart()
            $parts = $text.Split('|')
            $percent = 0.0
            $null = [double]::TryParse($parts[1].Trim().TrimEnd('%'), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$percent)
            Send-Message @{ type = 'progress'; percent = $percent; speed = $parts[2].Trim(); eta = $parts[3].Trim() }
        } elseif ($text.StartsWith('JTNAME|')) {
            $state.part = [IO.Path]::GetFileNameWithoutExtension($text.Substring(7))
        } elseif ($text.StartsWith('JTFILE|')) {
            $state.file = $text.Substring(7)
        } elseif ($text -match 'has already been downloaded') {
            $state.already = $true
        }
    } {
        # Cancelled: takes away the unfinished pieces this download made.
        if (-not $state.part) { return }
        Get-ChildItem -LiteralPath $folder -File | Where-Object {
            $_.LastWriteTime -ge $started -and $_.Name.StartsWith("$($state.part).") -and $_.Name -match '\.(part(-Frag\d+)?|ytdl|webp|jpg|temp\.\w+|f\d+(-\d+)?\.\w+)$'
        } | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    if ($result.code -ne 0) {
        $why = ($result.errors -split "`n" | Where-Object { $_ -match '^ERROR' } | Select-Object -Last 1)
        Send-Message @{ type = 'error'; code = 'download'; detail = "$why".Trim() }
        return
    }

    # Separately, so that missing subtitles don't fail the video.
    $subtitles = $null
    if ($request.subs -eq $true) {
        Send-Message @{ type = 'progress'; percent = 100; subtitles = $true }
        $subs = Invoke-Tool $yt ($common + @('--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'tr,en', '--convert-subs', 'srt') + $url) { }
        $base = if ($state.file) { [IO.Path]::GetFileNameWithoutExtension($state.file) } else { '' }
        $subtitles = [bool]($base -and (Test-Path -LiteralPath (Join-Path $folder "$base.tr.srt")) -or ($base -and (Test-Path -LiteralPath (Join-Path $folder "$base.en.srt"))))
    }
    $name = if ($state.file) { [IO.Path]::GetFileName($state.file) } else { '' }
    if ($state.file) {
        $null = New-Item -ItemType Directory -Force (Split-Path $Saved)
        [IO.File]::AppendAllText($Saved, "$($state.file)`r`n", $utf8)
    }
    Send-Message @{ type = 'done'; file = $name; already = $state.already; subtitles = $subtitles }
}

# Shows a file this helper downloaded, and nothing else, in its folder.
function Show-Download($request) {
    if (-not (Test-Path -LiteralPath $Saved)) { return }
    $path = [IO.File]::ReadAllLines($Saved, $utf8) | Where-Object { [IO.Path]::GetFileName($_) -ceq "$($request.file)" } | Select-Object -Last 1
    if ($path -and (Test-Path -LiteralPath $path -PathType Leaf)) {
        Start-Process explorer.exe "/select,`"$path`""
        Send-Message @{ type = 'shown' }
    } else {
        Send-Message @{ type = 'error'; code = 'gone' }
    }
}

try {
    $length = [BitConverter]::ToInt32((Read-Bytes 4), 0)
    if ($length -le 0 -or $length -gt 4096) { exit }
    $request = $utf8.GetString((Read-Bytes $length)) | ConvertFrom-Json
    # Completes only when the browser closes the pipe.
    $closed = $stdin.ReadAsync((New-Object byte[] 1), 0, 1)

    switch -CaseSensitive ($request.cmd) {
        'check' { Send-Message (Get-Tools) }
        'setup' { Install-Tools; Send-Message (Get-Tools) }
        'download' { Save-Video $request }
        'reveal' { Show-Download $request }
        default { throw 'unknown request' }
    }
} catch {
    Send-Message @{ type = 'error'; code = 'helper'; detail = "$($_.Exception.Message)" }
}
