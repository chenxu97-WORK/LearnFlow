param([ValidateRange(1,65535)][int]$Port = 47833, [switch]$Restart, [switch]$Admin)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if ($Admin) {
    & (Join-Path $PSScriptRoot 'scripts/start-ruoyi.ps1')
}
$studyAddress = "http://127.0.0.1:$Port"
$studyExisting = $null
try {
    $studyProbe = Invoke-RestMethod -Uri "$studyAddress/api/bootstrap" -TimeoutSec 2
    if ($studyProbe.activeCourse) {
        $studyCourseQuery = [Uri]::EscapeDataString([string]$studyProbe.activeCourse)
        $null = Invoke-RestMethod -Uri "$studyAddress/api/imports?course=$studyCourseQuery" -TimeoutSec 2
        $studyExisting = $studyProbe
    }
} catch {
    # No compatible local instance; start the requested port below.
}
if ($studyExisting -and -not $Restart) {
    try {
        $studyWorker = Invoke-WebRequest -Uri "$studyAddress/assets/pdf.worker.min.mjs" -TimeoutSec 5
        $studyPage = Invoke-WebRequest -Uri $studyAddress -TimeoutSec 2
        $studyReview = Invoke-RestMethod -Uri "$studyAddress/api/schedule?view=overview&course=$studyCourseQuery" -TimeoutSec 15
        $studyReport = Invoke-RestMethod -Uri "$studyAddress/api/report?period=7&course=$studyCourseQuery" -TimeoutSec 15
        $studyReportReady = $studyReport.period -eq '7' -and $studyReport.PSObject.Properties.Name -contains 'uniqueQuestions'
        $studyReviewReady = $studyReview.PSObject.Properties.Name -contains 'rows' -and $studyReview.PSObject.Properties.Name -contains 'drafts' -and $studyReview.reviewExportFormats -contains 'docx'
        $studyPdfReady = [string]$studyWorker.Headers['Content-Type'] -match '(?:text|application)/(?:java|ecma)script' -and
            [string]$studyPage.Headers['Content-Security-Policy'] -match 'wasm-unsafe-eval'
    } catch { $studyPdfReady = $false }
    if ($studyPdfReady -and $studyReviewReady -and $studyReportReady) {
        Write-Host "部门员工培训平台已运行，请打开 $studyAddress/#sources"
        return
    }
    Write-Host '检测到旧服务需要更新，将构建并更新服务。'
}
$runtime = Get-Command node -ErrorAction SilentlyContinue
if (-not $runtime) { throw '需要 Node.js 24 或更新版本。' }
if (
    -not (Test-Path -LiteralPath 'node_modules/ts-fsrs/package.json') -or
    -not (Test-Path -LiteralPath 'node_modules/antd/package.json') -or
    -not (Test-Path -LiteralPath 'node_modules/vite/package.json')
) {
    $packageManager = Get-Command pnpm -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $packageManager) { throw '请先运行 npm install 或 pnpm install 安装依赖。' }
    & $packageManager.Source install
    if ($LASTEXITCODE -ne 0) { throw '依赖安装失败。' }
}
$packageManager = Get-Command pnpm -ErrorAction SilentlyContinue
if (-not $packageManager) { throw '前端使用 Ant Design 组件，请安装 pnpm 后运行 pnpm install。' }
& $packageManager.Source run build:frontend
if ($LASTEXITCODE -ne 0) { throw '前端界面构建失败。' }
if ($studyExisting) {
    # Bind the restart to this port and a verified Node app entry; never stop
    # other Node processes. Let running imports finish before replacing it.
    foreach ($studyCourse in $studyExisting.courses) {
        $studyQuery = [Uri]::EscapeDataString([string]$studyCourse.id)
        $studyJobs = Invoke-RestMethod -Uri "$studyAddress/api/jobs?course=$studyQuery" -TimeoutSec 5
        $studyImports = Invoke-RestMethod -Uri "$studyAddress/api/imports?course=$studyQuery" -TimeoutSec 5
        if (@($studyJobs | Where-Object { $_.status -in @('running', 'queued') }).Count -or
            @($studyImports | Where-Object { -not $_.finished }).Count) {
            throw '仍有资料导入或读取任务在进行，请完成后重新运行启动脚本。'
        }
    }
    $studyConnection = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop |
        Where-Object { $_.LocalAddress -eq '127.0.0.1' })
    if ($studyConnection.Count -ne 1) { throw '无法唯一确认本地学习服务，未停止任何进程。' }
    $studyServerProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($studyConnection[0].OwningProcess)"
    if ($studyServerProcess.Name -ne 'node.exe' -or $studyServerProcess.CommandLine -notmatch 'app[/\\]server\.mjs(?:["\s]|$)') {
        throw '端口对应的进程不是预期的学习服务，未停止任何进程。'
    }
    Stop-Process -Id $studyServerProcess.ProcessId -ErrorAction Stop
    Wait-Process -Id $studyServerProcess.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
}
$env:STUDY_PORT = [string]$Port
Write-Host "请在浏览器打开部门员工培训平台：$studyAddress/#sources"
& $runtime.Source 'app/server.mjs'
