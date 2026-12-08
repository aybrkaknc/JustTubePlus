# JustTubePlus download helper: a native messaging host.
#
# The browser starts it with one request on stdin and reads replies on stdout,
# each a 4-byte length and then JSON. Requests: check, setup, download, reveal.
# Closing stdin cancels the download.
#
# A download is a video, a part of one (start and end), or a playlist. Nothing
# from the request goes into a command line except a checked video or playlist
# ID, checked numbers and values from fixed lists.

$ErrorActionPreference = 'Stop'
$HelperVersion = 3 # content/download.js asks for an update when it's older.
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

function Add-Saved([string]$path) {
    $null = New-Item -ItemType Directory -Force (Split-Path $Saved)
    [IO.File]::AppendAllText($Saved, "$path`r`n", $utf8)
}

function ConvertTo-Number([string]$text) {
    $number = 0.0
    $null = [double]::TryParse($text.Trim().TrimEnd('%'), [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$number)
    return $number
}

# 65.4 -> "1.05", for file names.
function Format-Time([double]$seconds) {
    $t = [TimeSpan]::FromSeconds([Math]::Floor($seconds))
    if ($t.TotalHours -ge 1) { return '{0}.{1:00}.{2:00}' -f [Math]::Floor($t.TotalHours), $t.Minutes, $t.Seconds }
    return '{0}.{1:00}' -f $t.Minutes, $t.Seconds
}

# Re-encodes a clip to stay under 10 MB.
function Compress-Clip($ffmpeg, [string]$source, [string]$target, [double]$length) {
    $bits = [Math]::Floor(10000000 * 8 * 0.92 / $length) - 128000
    $bits = [Math]::Max(100000, [Math]::Min($bits, 8000000))
    foreach ($try in 1..3) {
        $height = if ($bits -lt 800000) { 480 } elseif ($bits -lt 2000000) { 720 } else { 1080 }
        $state = @{ sent = [Diagnostics.Stopwatch]::StartNew() }
        $result = Invoke-Tool $ffmpeg @('-y', '-v', 'error', '-nostats', '-progress', 'pipe:1', '-i', $source,
            '-vf', "scale=-2:'min($height,ih)'", '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p',
            '-b:v', "$bits", '-maxrate', "$bits", '-bufsize', "$(2 * $bits)", '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', $target) {
            param($text)
            if ($text -notmatch '^out_time_us=(\d+)' -or $state.sent.ElapsedMilliseconds -lt 300) { return }
            $state.sent.Restart()
            Send-Message @{ type = 'progress'; stage = 'compress'; percent = [Math]::Min(100, [Math]::Round([double]$Matches[1] / 10000 / $length, 1)) }
        } { Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue }
        if ($result.code -ne 0) { return $false }
        if ((Get-Item -LiteralPath $target).Length -le 10000000) { return $true }
        $bits = [Math]::Floor($bits * 0.8)
    }
    return $true
}

function Save-Video($request) {
    $list = "$($request.list)"
    if ($list) {
        # Public playlists. Mixes, Watch later and Liked need your account.
        if ($list -cnotmatch '^(PL|OL|UU)[A-Za-z0-9_-]{10,64}$') { throw 'bad playlist id' }
    } elseif ($request.id -cnotmatch '^[A-Za-z0-9_-]{11}$') { throw 'bad video id' }
    if (@('video', 'audio') -cnotcontains $request.kind) { throw 'bad kind' }
    if (@('best', '1080', '720', '480') -cnotcontains $request.quality) { throw 'bad quality' }

    $clip = $null -ne $request.start
    $fit = $clip -and $request.fit -eq $true -and $request.kind -ceq 'video'
    if ($clip) {
        $from = [double]$request.start
        $to = [double]$request.end
        if ($list -or -not ($from -ge 0 -and $to -gt $from -and $to -le 86400)) { throw 'bad range' }
        if ($fit -and $to - $from -gt 181) { throw 'too long to fit 10 MB' }
    }

    $yt = Find-Tool 'yt-dlp'
    $ffmpeg = Find-Tool 'ffmpeg'
    if (-not $yt -or -not $ffmpeg) { Send-Message @{ type = 'error'; code = 'tools' }; return }

    $folder = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
    $url = if ($list) { "https://www.youtube.com/playlist?list=$list" } else { "https://www.youtube.com/watch?v=$($request.id)" }
    $name = '%(channel,uploader)s - %(title).150B.%(ext)s'
    $into = $folder
    if ($clip) {
        $name = "%(channel,uploader)s - %(title).120B ($(Format-Time $from)-$(Format-Time $to)).%(ext)s"
        # Fitting starts from a copy out of the way.
        if ($fit) { $into = Join-Path ([IO.Path]::GetTempPath()) "JustTubePlus-$PID" }
    }
    if ($list) { $name = '%(playlist_title).80B/%(playlist_index)02d - %(channel,uploader)s - %(title).100B.%(ext)s' }

    # @(…): one item alone would turn the sum below into one long string.
    $playlist = @(if ($list) { '--yes-playlist', '--ignore-errors' } else { '--no-playlist' })
    $common = $playlist + @('--ignore-config', '--windows-filenames', '--encoding', 'utf-8', '--ffmpeg-location', (Split-Path $ffmpeg), '-P', $into, '-o', $name)
    $deno = Find-Tool 'deno'
    if ($deno) { $common += @('--js-runtimes', "deno:$deno") }
    $range = @()
    if ($clip) {
        $invariant = [Globalization.CultureInfo]::InvariantCulture
        $range = @('--download-sections', "*$($from.ToString($invariant))-$($to.ToString($invariant))", '--force-keyframes-at-cuts')
    }

    $arguments = $common + $range + @('--newline', '--no-overwrites', '--embed-thumbnail', '--embed-metadata', '--progress', '--no-quiet',
        '--progress-template', 'download:JT|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(info.playlist_index)s|%(info.n_entries)s',
        '--print', 'before_dl:JTNAME|%(filename)s', '--print', 'after_move:JTFILE|%(filepath)s', '--no-simulate')
    if (-not $clip) { $arguments += '--embed-chapters' }
    if ($request.kind -ceq 'audio') {
        $arguments += @('-x', '--audio-format', 'mp3', '--audio-quality', '0')
    } else {
        # A part is cut by re-encoding, which is quick enough up to 1080p H.264.
        $sort = if ($clip) { 'res:1080,vcodec:h264,acodec:m4a' }
        elseif ($request.quality -ceq 'best') { 'res,fps,vcodec:h264,acodec:m4a' }
        else { "res:$($request.quality),vcodec:h264,acodec:m4a" }
        $arguments += @('-f', 'bv*+ba/b', '-S', $sort, '--merge-output-format', 'mp4', '--remux-video', 'mp4')
    }

    $state = @{ file = $null; files = New-Object Collections.ArrayList; part = $null; already = $false; total = 0; sent = [Diagnostics.Stopwatch]::StartNew() }
    $started = (Get-Date).AddSeconds(-2)
    # Takes away the unfinished pieces this download made.
    $tidy = {
        if ($fit) { Remove-Item -LiteralPath $into -Recurse -Force -ErrorAction SilentlyContinue; return }
        if (-not $state.part) { return }
        $where = Split-Path $state.part
        $base = [IO.Path]::GetFileNameWithoutExtension($state.part)
        Get-ChildItem -LiteralPath $where -File | Where-Object {
            $_.LastWriteTime -ge $started -and $_.Name.StartsWith("$base.") -and ($clip -or $_.Name -match '\.(part(-Frag\d+)?|ytdl|webp|jpg|temp\.\w+|f\d+(-\d+)?\.\w+)$')
        } | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    $result = Invoke-Tool $yt ($arguments + $url) {
        param($text)
        if ($text.StartsWith('JT|')) {
            if ($state.sent.ElapsedMilliseconds -lt 300) { return }
            $state.sent.Restart()
            $parts = $text.Split('|')
            $message = @{ type = 'progress'; percent = (ConvertTo-Number $parts[1]); speed = $parts[2].Trim(); eta = $parts[3].Trim() }
            if ($list) {
                $message.index = [int](ConvertTo-Number $parts[4])
                $message.total = [int](ConvertTo-Number $parts[5])
                $state.total = $message.total
            }
            Send-Message $message
        } elseif ($text.StartsWith('JTNAME|')) {
            $state.part = $text.Substring(7)
        } elseif ($text.StartsWith('JTFILE|')) {
            $state.file = $text.Substring(7)
            $null = $state.files.Add($state.file)
        } elseif ($text -match 'has already been downloaded') {
            $state.already = $true
        } elseif ($text -match 'Downloading item \d+ of (\d+)') {
            $state.total = [int]$Matches[1]
        }
    } $tidy
    # A playlist goes on past videos it can't get.
    if ($result.code -ne 0 -and -not ($list -and $state.files.Count)) {
        $why = ($result.errors -split "`n" | Where-Object { $_ -match '^ERROR' } | Select-Object -Last 1)
        & $tidy
        Send-Message @{ type = 'error'; code = 'download'; detail = "$why".Trim() }
        return
    }

    if ($fit) {
        $base = [IO.Path]::GetFileNameWithoutExtension($state.file)
        $target = Join-Path $folder "$base 10MB.mp4"
        $state.already = Test-Path -LiteralPath $target
        $fitted = $state.already -or (Compress-Clip $ffmpeg $state.file $target ($to - $from))
        & $tidy
        if (-not $fitted) { Send-Message @{ type = 'error'; code = 'download'; detail = 'ffmpeg failed' }; return }
        $state.file = $target
        $state.files = @($target)
    }

    # Separately, so that missing subtitles don't fail the video.
    $subtitles = $null
    if ($request.subs -eq $true -and -not $clip) {
        Send-Message @{ type = 'progress'; percent = 100; subtitles = $true }
        $null = Invoke-Tool $yt ($common + @('--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'tr,en', '--convert-subs', 'srt') + $url) { }
        $subtitles = [bool]($state.files | Where-Object {
                $base = [IO.Path]::ChangeExtension($_, $null).TrimEnd('.')
                (Test-Path -LiteralPath "$base.tr.srt") -or (Test-Path -LiteralPath "$base.en.srt")
            })
    }
    foreach ($path in $state.files) { Add-Saved $path }
    $done = @{ type = 'done'; file = if ($state.file) { [IO.Path]::GetFileName($state.file) } else { '' }; already = $state.already; subtitles = $subtitles }
    if ($list) {
        $done.count = $state.files.Count
        $done.failed = [Math]::Max(0, $state.total - $state.files.Count)
    }
    Send-Message $done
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
