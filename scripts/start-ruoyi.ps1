param([switch]$Validate)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$composeFile = Join-Path $projectRoot 'backend/platform/ruoyi/compose.yml'
$runtimeDir = Join-Path $projectRoot '.local/ruoyi'
$revision = '4352ed8657bb5600879c5301f391c903a763cbce'
$checksum = 'B1A74E20DE2750C443665A936CFA4068095249F08F588A46BF6F08D116D5AD03'
$source = Join-Path $runtimeDir "RuoYi-FastAPI-$revision"
$archive = Join-Path $runtimeDir "RuoYi-FastAPI-$revision.zip"
$ready = Join-Path $source '.source-ready'
$envFile = Join-Path $runtimeDir '.env'
$docker = Get-Command docker.exe -CommandType Application

New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
if (-not (Test-Path -LiteralPath $ready)) {
    if (-not (Test-Path -LiteralPath $archive)) {
        $download = "$archive.download"
        Invoke-WebRequest -Uri "https://codeload.github.com/insistence/RuoYi-FastAPI/zip/$revision" -OutFile $download -TimeoutSec 120
        Move-Item -LiteralPath $download -Destination $archive -Force
    }
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $checksum) {
        throw "RuoYi source archive failed SHA-256 verification: $archive"
    }
    & tar.exe -xf $archive -C $runtimeDir
    if ($LASTEXITCODE) { throw 'RuoYi source extraction failed.' }
    New-Item -ItemType File -Path $ready -Force | Out-Null
}

function New-RuoyiSecret {
    $bytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

$existingSettings = if (Test-Path -LiteralPath $envFile) { Get-Content -LiteralPath $envFile }
foreach ($key in @('RUOYI_MYSQL_ROOT_PASSWORD', 'RUOYI_MYSQL_PASSWORD', 'RUOYI_JWT_SECRET')) {
    if (-not ($existingSettings -match "^$key=")) {
        "$key=$(New-RuoyiSecret)" | Add-Content -LiteralPath $envFile -Encoding Ascii
    }
}

$env:RUOYI_SOURCE = $source.Replace('\', '/')
$composeArgs = @('compose', '--env-file', $envFile, '-f', $composeFile)
& $docker.Source @composeArgs config --quiet
if ($LASTEXITCODE) { throw 'RuoYi Compose configuration is invalid.' }
if ($Validate) { return }

& $docker.Source info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE) { throw 'Docker Linux engine is unavailable. Start Docker Desktop and retry.' }
& $docker.Source @composeArgs up --detach --build --wait --wait-timeout 180
if ($LASTEXITCODE) { throw 'RuoYi services failed to start.' }

$address = 'http://127.0.0.1:12580'
$captcha = Invoke-RestMethod -Uri "$address/docker-api/captchaImage" -TimeoutSec 15
if ($captcha.code -ne 200) { throw 'RuoYi login API did not return a successful response.' }
Write-Host "RuoYi admin: $address"
