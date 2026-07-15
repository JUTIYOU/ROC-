param(
    [int]$Port = 8765,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$webRoot = [System.IO.Path]::GetFullPath((Join-Path $root "web"))
$utf8 = New-Object System.Text.UTF8Encoding($false)

function ConvertTo-JsonBytes {
    param($Value)
    $json = $Value | ConvertTo-Json -Depth 16 -Compress
    return $utf8.GetBytes($json)
}

function Write-HttpResponse {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$Status,
        [string]$ContentType,
        [byte[]]$Body,
        [hashtable]$ExtraHeaders = @{}
    )

    $statusText = @{
        200 = "OK"
        204 = "No Content"
        400 = "Bad Request"
        404 = "Not Found"
        405 = "Method Not Allowed"
        413 = "Payload Too Large"
        500 = "Internal Server Error"
        502 = "Bad Gateway"
    }[$Status]

    if (-not $statusText) { $statusText = "Error" }
    if ($null -eq $Body) { $Body = [byte[]]@() }

    $headers = @(
        "HTTP/1.1 $Status $statusText",
        "Content-Type: $ContentType",
        "Content-Length: $($Body.Length)",
        "Connection: close",
        "X-Content-Type-Options: nosniff",
        "Referrer-Policy: no-referrer"
    )

    foreach ($name in $ExtraHeaders.Keys) {
        $headers += "$name`: $($ExtraHeaders[$name])"
    }

    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes(($headers -join "`r`n") + "`r`n`r`n")
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
    $Stream.Flush()
}

function Read-HttpRequest {
    param([System.Net.Sockets.NetworkStream]$Stream)

    $headerBuffer = New-Object System.Collections.Generic.List[byte]
    $lastFour = New-Object System.Collections.Generic.Queue[byte]
    $single = New-Object byte[] 1

    while ($headerBuffer.Count -lt 65536) {
        $read = $Stream.Read($single, 0, 1)
        if ($read -eq 0) { return $null }
        $value = $single[0]
        $headerBuffer.Add($value)
        $lastFour.Enqueue($value)
        if ($lastFour.Count -gt 4) { [void]$lastFour.Dequeue() }
        if ($lastFour.Count -eq 4) {
            $tail = $lastFour.ToArray()
            if ($tail[0] -eq 13 -and $tail[1] -eq 10 -and $tail[2] -eq 13 -and $tail[3] -eq 10) {
                break
            }
        }
    }

    if ($headerBuffer.Count -ge 65536) { throw "Request headers are too large." }
    $headerText = [System.Text.Encoding]::ASCII.GetString($headerBuffer.ToArray())
    $lines = $headerText -split "`r`n"
    $requestLine = $lines[0] -split " "
    if ($requestLine.Count -lt 2) { throw "Invalid request line." }

    $headers = @{}
    for ($i = 1; $i -lt $lines.Count; $i++) {
        $line = $lines[$i]
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        $separator = $line.IndexOf(":")
        if ($separator -gt 0) {
            $name = $line.Substring(0, $separator).Trim().ToLowerInvariant()
            $headers[$name] = $line.Substring($separator + 1).Trim()
        }
    }

    $contentLength = 0
    if ($headers.ContainsKey("content-length")) {
        $contentLength = [int]$headers["content-length"]
    }
    if ($contentLength -gt 1048576) { throw "PayloadTooLarge" }

    $body = New-Object byte[] $contentLength
    $offset = 0
    while ($offset -lt $contentLength) {
        $read = $Stream.Read($body, $offset, $contentLength - $offset)
        if ($read -eq 0) { throw "Unexpected end of request body." }
        $offset += $read
    }

    return [pscustomobject]@{
        Method = $requestLine[0].ToUpperInvariant()
        Target = $requestLine[1]
        Headers = $headers
        Body = $body
    }
}

function Get-MimeType {
    param([string]$Path)
    switch ([System.IO.Path]::GetExtension($Path).ToLowerInvariant()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css"  { return "text/css; charset=utf-8" }
        ".js"   { return "application/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".txt"  { return "text/plain; charset=utf-8" }
        ".svg"  { return "image/svg+xml" }
        ".png"  { return "image/png" }
        ".ico"  { return "image/x-icon" }
        default  { return "application/octet-stream" }
    }
}

function Get-ChatEndpoint {
    param([string]$BaseUrl)
    $clean = $BaseUrl.Trim().TrimEnd("/")
    if ($clean.EndsWith("/chat/completions", [System.StringComparison]::OrdinalIgnoreCase)) {
        return $clean
    }
    if ($clean.EndsWith("/v1", [System.StringComparison]::OrdinalIgnoreCase)) {
        return "$clean/chat/completions"
    }
    return "$clean/v1/chat/completions"
}

function Get-NormalizedBaseUrl {
    param([string]$BaseUrl)
    if ([string]::IsNullOrWhiteSpace($BaseUrl)) { return "" }
    return $BaseUrl.Trim().TrimEnd("/").ToLowerInvariant()
}

function Get-MessageContent {
    param($Message)

    if ($null -eq $Message) { return "" }
    $value = $Message.content

    if ($value -is [System.Array]) {
        $parts = @()
        foreach ($item in $value) {
            if ($null -ne $item.text) {
                $parts += [string]$item.text
            }
        }
        return ($parts -join "`n")
    }

    return [string]$value
}

function Invoke-ModelApi {
    param($InputObject)

    $requestedBaseUrl = [string]$InputObject.baseUrl
    $model = [string]$InputObject.model
    $apiKey = [string]$InputObject.apiKey
    $configuredBaseUrl = if ($env:ROC_MODEL_BASE_URL) { $env:ROC_MODEL_BASE_URL } else { "http://127.0.0.1:11434/v1" }
    $baseUrl = if ([string]::IsNullOrWhiteSpace($requestedBaseUrl)) { $configuredBaseUrl } else { $requestedBaseUrl }
    if ([string]::IsNullOrWhiteSpace($model)) { $model = $env:ROC_MODEL }

    # 环境变量密钥只允许发送到同一个预配置地址，避免界面改址后误发密钥。
    # 先计算各个条件，避免旧版 Windows PowerShell 对多行条件和嵌套函数调用产生解析歧义。
    $normalizedBaseUrl = Get-NormalizedBaseUrl -BaseUrl $baseUrl
    $normalizedConfiguredBaseUrl = Get-NormalizedBaseUrl -BaseUrl $configuredBaseUrl
    $apiKeyMissing = [string]::IsNullOrWhiteSpace($apiKey)
    $configuredApiKeyExists = -not [string]::IsNullOrWhiteSpace($env:ROC_MODEL_API_KEY)
    $isConfiguredEndpoint = $normalizedBaseUrl -eq $normalizedConfiguredBaseUrl

    if ($apiKeyMissing -and $configuredApiKeyExists -and $isConfiguredEndpoint) {
        $apiKey = $env:ROC_MODEL_API_KEY
    }

    if ([string]::IsNullOrWhiteSpace($model)) {
        throw "Model name is required."
    }

    $endpoint = Get-ChatEndpoint $baseUrl
    $uri = $null
    if (-not [System.Uri]::TryCreate($endpoint, [System.UriKind]::Absolute, [ref]$uri)) {
        throw "Model endpoint is invalid."
    }
    if ($uri.Scheme -ne "http" -and $uri.Scheme -ne "https") {
        throw "Model endpoint must use HTTP or HTTPS."
    }

    $messages = @($InputObject.messages)
    if ($messages.Count -lt 1 -or $messages.Count -gt 64) {
        throw "Messages must contain between 1 and 64 items."
    }
    foreach ($message in $messages) {
        if (
            [string]::IsNullOrWhiteSpace([string]$message.role) -or
            [string]::IsNullOrWhiteSpace([string]$message.content)
        ) {
            throw "Each message must contain role and content."
        }
    }

    $payload = [ordered]@{
        model = $model
        messages = $messages
        temperature = 0.0
        stream = $false
        max_tokens = 2600
    }
    $payloadJson = $payload | ConvertTo-Json -Depth 16 -Compress

    Add-Type -AssemblyName System.Net.Http
    $handler = New-Object System.Net.Http.HttpClientHandler
    $client = New-Object System.Net.Http.HttpClient($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(180)
    $request = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, $endpoint)
    $request.Content = New-Object System.Net.Http.StringContent($payloadJson, $utf8, "application/json")
    $request.Headers.UserAgent.ParseAdd("Roc-Agent/1.2")
    if (-not [string]::IsNullOrWhiteSpace($apiKey)) {
        $request.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", $apiKey)
    }

    $started = [DateTimeOffset]::UtcNow
    try {
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $responseText = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        if (-not $response.IsSuccessStatusCode) {
            $trimmed = if ($responseText.Length -gt 600) { $responseText.Substring(0, 600) } else { $responseText }
            if (-not [string]::IsNullOrWhiteSpace($apiKey)) {
                $trimmed = $trimmed.Replace($apiKey, "***")
            }
            throw "Upstream returned $([int]$response.StatusCode): $trimmed"
        }
        $parsed = $responseText | ConvertFrom-Json
        $content = Get-MessageContent $parsed.choices[0].message
        if ([string]::IsNullOrWhiteSpace($content)) {
            throw "Model response did not contain message content."
        }
        $elapsed = [int]([DateTimeOffset]::UtcNow - $started).TotalMilliseconds
        return [ordered]@{ ok = $true; content = $content; latencyMs = $elapsed }
    }
    finally {
        $request.Dispose()
        $client.Dispose()
        $handler.Dispose()
    }
}

function Handle-Request {
    param(
        $Request,
        [System.Net.Sockets.NetworkStream]$Stream
    )

    $targetPath = ($Request.Target -split "\?", 2)[0]

    if ($Request.Method -eq "OPTIONS") {
        Write-HttpResponse $Stream 204 "text/plain; charset=utf-8" ([byte[]]@()) @{
            "Allow" = "GET, POST, OPTIONS"
        }
        return
    }

    if ($targetPath -eq "/api/config" -and $Request.Method -eq "GET") {
        $configuredBaseUrl = if ($env:ROC_MODEL_BASE_URL) { $env:ROC_MODEL_BASE_URL } else { "http://127.0.0.1:11434/v1" }
        $provider = if ($env:ROC_MODEL_PROVIDER) {
            $env:ROC_MODEL_PROVIDER
        } elseif ($configuredBaseUrl -match "^https?://(127\.0\.0\.1|localhost)(:|/)") {
            "ollama"
        } else {
            "openai-compatible"
        }
        $config = [ordered]@{
            provider = $provider
            baseUrl = $configuredBaseUrl
            model = if ($env:ROC_MODEL) { $env:ROC_MODEL } else { "qwen3.5:9b" }
            apiKeyConfigured = -not [string]::IsNullOrWhiteSpace($env:ROC_MODEL_API_KEY)
        }
        Write-HttpResponse $Stream 200 "application/json; charset=utf-8" (ConvertTo-JsonBytes $config) @{
            "Cache-Control" = "no-store"
        }
        return
    }

    if ($targetPath -eq "/api/model" -and $Request.Method -eq "POST") {
        try {
            $bodyText = $utf8.GetString($Request.Body)
            $inputObject = $bodyText | ConvertFrom-Json
            $result = Invoke-ModelApi $inputObject
            Write-HttpResponse $Stream 200 "application/json; charset=utf-8" (ConvertTo-JsonBytes $result) @{
                "Cache-Control" = "no-store"
            }
        }
        catch {
            $errorBody = [ordered]@{ ok = $false; error = $_.Exception.Message }
            Write-HttpResponse $Stream 502 "application/json; charset=utf-8" (ConvertTo-JsonBytes $errorBody) @{
                "Cache-Control" = "no-store"
            }
        }
        return
    }

    if ($Request.Method -ne "GET") {
        Write-HttpResponse $Stream 405 "application/json; charset=utf-8" (ConvertTo-JsonBytes @{ error = "Method not allowed." })
        return
    }

    if ($targetPath -eq "/favicon.ico") {
        Write-HttpResponse $Stream 204 "image/x-icon" ([byte[]]@())
        return
    }

    $relative = if ($targetPath -eq "/") { "index.html" } else { [Uri]::UnescapeDataString($targetPath.TrimStart("/")) }
    $candidate = [System.IO.Path]::GetFullPath((Join-Path $webRoot $relative.Replace("/", [System.IO.Path]::DirectorySeparatorChar)))
    if (-not $candidate.StartsWith($webRoot, [System.StringComparison]::OrdinalIgnoreCase) -or -not [System.IO.File]::Exists($candidate)) {
        Write-HttpResponse $Stream 404 "text/plain; charset=utf-8" ($utf8.GetBytes("Not found."))
        return
    }

    $staticHeaders = @{
        "Cache-Control" = "no-cache"
        "Content-Security-Policy" = "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    }
    Write-HttpResponse $Stream 200 (Get-MimeType $candidate) ([System.IO.File]::ReadAllBytes($candidate)) $staticHeaders
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
$url = "http://127.0.0.1:$Port/"
Write-Host "Roc agent is running at $url"
Write-Host "Press Ctrl+C to stop."

if (-not $NoBrowser) {
    Start-Process $url
}

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 190000
            $client.SendTimeout = 190000
            $stream = $client.GetStream()
            try {
                $request = Read-HttpRequest $stream
                if ($null -ne $request) {
                    Handle-Request $request $stream
                }
            }
            catch {
                $status = if ($_.Exception.Message -eq "PayloadTooLarge") { 413 } else { 500 }
                $errorBody = ConvertTo-JsonBytes @{ error = $_.Exception.Message }
                try { Write-HttpResponse $stream $status "application/json; charset=utf-8" $errorBody } catch {}
            }
            finally {
                $stream.Dispose()
            }
        }
        finally {
            $client.Dispose()
        }
    }
}
finally {
    $listener.Stop()
}
