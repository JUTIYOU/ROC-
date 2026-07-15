param(
    [int]$Port = 8765,
    [switch]$NoBrowser
)

if ([string]::IsNullOrWhiteSpace($env:ROC_MODEL_BASE_URL)) {
    $env:ROC_MODEL_BASE_URL = "http://127.0.0.1:11434/v1"
}
if ([string]::IsNullOrWhiteSpace($env:ROC_MODEL)) {
    $env:ROC_MODEL = "qwen3.5:9b"
}
if ([string]::IsNullOrWhiteSpace($env:ROC_MODEL_PROVIDER)) {
    if ($env:ROC_MODEL_BASE_URL -match "^https?://(127\.0\.0\.1|localhost)(:|/)") {
        $env:ROC_MODEL_PROVIDER = "ollama"
    } else {
        $env:ROC_MODEL_PROVIDER = "openai-compatible"
    }
}

$server = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "server.ps1"
& $server -Port $Port -NoBrowser:$NoBrowser
