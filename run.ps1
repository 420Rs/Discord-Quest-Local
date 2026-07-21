param(
    [switch]$Run,
    [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$hadToken = Test-Path Env:DISCORD_TOKEN

if (-not $hadToken) {
    $secure = Read-Host 'Discord user token (not saved)' -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        $plainToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim()
        $plainToken = $plainToken -replace '^TOKEN\s*=\s*', ''
        $plainToken = $plainToken.Trim('"', "'")
        $env:DISCORD_TOKEN = $plainToken
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}

try {
    $mode = if ($Run) { '--run' } else { '--list' }
    & node (Join-Path $PSScriptRoot 'quest-runner.mjs') $mode
    $exitCode = $LASTEXITCODE
}
finally {
    if (-not $hadToken) {
        Remove-Item Env:DISCORD_TOKEN -ErrorAction SilentlyContinue
    }
}

if (-not $NoPause) {
    if ($exitCode -eq 0) {
        Write-Host "`nHoan tat." -ForegroundColor Green
    }
    else {
        Write-Host "`nChuong trinh dung do loi (exit $exitCode). Xem thong bao phia tren." -ForegroundColor Red
    }
    Read-Host 'Nhan Enter de dong cua so' | Out-Null
}

exit $exitCode
