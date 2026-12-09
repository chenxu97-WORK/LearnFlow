param([string]$BasePythonPath)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

$launcherArgs = @()
if (-not $BasePythonPath) {
    $bundledPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
    if (Test-Path -LiteralPath $bundledPython) {
        $BasePythonPath = $bundledPython
    }
    $launcher = Get-Command py, python -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $BasePythonPath -and -not $launcher) {
        throw 'PP-OCRv6 需要 Python 3.12。请安装 Python 3.12，或使用 -BasePythonPath 指定 python.exe。'
    }
    if (-not $BasePythonPath) {
        $BasePythonPath = $launcher.Source
        if ($launcher.Name -eq 'py.exe') { $launcherArgs = @('-3.12') }
    }
}

$pythonPath = Join-Path $PSScriptRoot '..\.local\ocr-paddle\Scripts\python.exe'
$pythonPath = [System.IO.Path]::GetFullPath($pythonPath)
$environmentPath = [System.IO.Path]::GetDirectoryName([System.IO.Path]::GetDirectoryName($pythonPath))
$version = & $BasePythonPath @launcherArgs --version
if ($version -notmatch 'Python 3\.12\.') {
    throw 'PP-OCRv6 环境需要 Python 3.12，请安装后重新运行本脚本。'
}
if (-not (Test-Path -LiteralPath $pythonPath)) {
    & $BasePythonPath @launcherArgs -m venv $environmentPath
    if ($LASTEXITCODE -ne 0) { throw '创建 PP-OCRv6 Python 环境失败。' }
}

& $pythonPath -m pip install --upgrade pip -i https://pypi.tuna.tsinghua.edu.cn/simple
if ($LASTEXITCODE -ne 0) { throw '升级 OCR 环境安装工具失败。' }
& $pythonPath -m pip install 'paddlepaddle==3.3.1' 'paddlex==3.8.0' 'paddleocr==3.8.0' -i https://pypi.tuna.tsinghua.edu.cn/simple
if ($LASTEXITCODE -ne 0) { throw '安装 PaddleOCR 失败。' }

Write-Host 'PP-OCRv6 环境已安装。首次扫描识别会从 ModelScope 下载模型，请预留磁盘空间。'
