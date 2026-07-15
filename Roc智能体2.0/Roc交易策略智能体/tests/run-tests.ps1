$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$testFile = Join-Path $root "tests\browser-tests.html"
$profile = Join-Path "C:\tmp" ("roc-agent-browser-tests-" + [guid]::NewGuid().ToString("N"))
$candidates = @(
    "C:\Program Files\Google\Chrome\Application\chrome.exe",
    "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
)
$browser = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $browser) { throw "Edge or Chrome is required to run browser tests." }

$uri = [System.Uri]::new((Resolve-Path -LiteralPath $testFile).Path).AbsoluteUri
try {
    $text = (& $browser --headless=new --disable-gpu --no-sandbox --disable-background-mode --allow-file-access-from-files --virtual-time-budget=1500 --user-data-dir="$profile" --dump-dom "$uri" 2>&1 | Out-String)
    if ($text -notmatch "ALL_TESTS_PASSED") {
        Write-Output $text
        throw "Browser rule tests failed."
    }

    $match = [regex]::Match($text, "ALL_TESTS_PASSED[\s\S]*?</pre>")
    if ($match.Success) {
        Write-Output ($match.Value -replace "</pre>$", "" -replace "&gt;", ">" -replace "&lt;", "<" -replace "&amp;", "&")
    } else {
        Write-Output "ALL_TESTS_PASSED"
    }

    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) {
        & $node.Source (Join-Path $root "tests\optimizer-tests.js")
        if ($LASTEXITCODE -ne 0) {
            throw "Optimizer tests failed."
        }
    } else {
        Write-Output "Node.js not found; optimizer enumeration tests were skipped."
    }
}
finally {
    if (Test-Path -LiteralPath $profile) {
        Remove-Item -LiteralPath $profile -Recurse -Force -ErrorAction SilentlyContinue
    }
}
