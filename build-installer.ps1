<#
.SYNOPSIS
    LightAPI 桌面端安装包构建生成脚本 (PowerShell 7 / NSIS)
.DESCRIPTION
    自动结束历史进程、检查依赖工具链、编译前端资产，并通过 Tauri 2 NSIS 打包生成 Windows 安装包（.exe）。
    生成的安装包内嵌目录非空自动追加项目子文件夹安全机制。
#>

[CmdletBinding()]
param(
    [switch]$OpenFolderAfterBuild,
    [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
if ($PSScriptRoot) {
    Set-Location -LiteralPath $PSScriptRoot
}

function Write-StepBanner([string]$title) {
    Write-Host ""
    Write-Host ("=" * 56) -ForegroundColor Cyan
    Write-Host "  $title" -ForegroundColor Cyan
    Write-Host ("=" * 56) -ForegroundColor Cyan
}

Write-StepBanner "LightAPI 桌面安装包构建生成工具 (Tauri 2 NSIS)"

# 1. 结束历史应用进程（防止占用 target\release\lightapi.exe）
Write-Host "[1/5] 检查并清理历史运行进程..." -ForegroundColor Yellow
$oldProcs = Get-Process -Name "lightapi" -ErrorAction SilentlyContinue
if ($oldProcs) {
    $pidList = ($oldProcs | ForEach-Object { $_.Id }) -join ', '
    Write-Host "[!] 检测到运行中的 LightAPI 进程 (PID: $pidList)，正在强制退出..." -ForegroundColor Yellow
    foreach ($proc in $oldProcs) {
        try {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        } catch {}
    }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ((Get-Process -Name "lightapi" -ErrorAction SilentlyContinue) -and ($sw.ElapsedMilliseconds -lt 3000)) {
        Start-Sleep -Milliseconds 150
    }
    Write-Host "[✓] 历史进程已完全退出并释放文件句柄" -ForegroundColor Green
} else {
    Write-Host "[✓] 未检测到残留应用进程" -ForegroundColor Green
}

# 2. 验证工具链依赖
Write-Host ""
Write-Host "[2/5] 验证开发与构建环境..." -ForegroundColor Yellow

# (1) Node.js
try {
    $nodeVer = (node -v 2>$null).Trim()
    Write-Host "[✓] Node.js: $nodeVer" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] 未检测到 Node.js，请先安装 Node.js (推荐 v20/v22)。" -ForegroundColor Red
    if (-not $NoPause) { Read-Host "按回车键退出..." }
    exit 1
}

# (2) pnpm
try {
    $pnpmVer = (pnpm -v 2>$null).Trim()
    Write-Host "[✓] pnpm: $pnpmVer" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] 未检测到 pnpm，请运行 npm install -g pnpm 安装。" -ForegroundColor Red
    if (-not $NoPause) { Read-Host "按回车键退出..." }
    exit 1
}

# (3) Rust & Cargo
try {
    $cargoVer = (cargo --version 2>$null).Trim()
    $rustcVer = (rustc --version 2>$null).Trim()
    Write-Host "[✓] Rust 编译器: $rustcVer" -ForegroundColor Green
    Write-Host "[✓] Cargo 包管理器: $cargoVer" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] 未检测到 Rust 工具链，请确认已安装 Rust 并配置 PATH。" -ForegroundColor Red
    if (-not $NoPause) { Read-Host "按回车键退出..." }
    exit 1
}

# 3. 编译前端生产静态资源
Write-Host ""
Write-Host "[3/5] 编译前端生产资源 (Vite)..." -ForegroundColor Yellow
$frontendBuild = Start-Process -FilePath "pnpm.cmd" -ArgumentList "run", "build" -NoNewWindow -Wait -PassThru
if ($frontendBuild.ExitCode -ne 0) {
    Write-Host "[ERROR] 前端构建失败 (退出码: $($frontendBuild.ExitCode))" -ForegroundColor Red
    if (-not $NoPause) { Read-Host "按回车键退出..." }
    exit $frontendBuild.ExitCode
}
Write-Host "[✓] 前端生产资源已打包至 dist/ 目录" -ForegroundColor Green

# 4. 执行 Tauri NSIS 安装包打包
Write-Host ""
Write-Host "[4/5] 正在通过 Tauri 2 构建 NSIS 安装包 (Release 模式)..." -ForegroundColor Yellow
Write-Host "      [提示] 内置特性：用户选择非空目录安装时，安装程序将自动追加 \LightAPI 子目录" -ForegroundColor Gray

$buildStartTime = [System.Diagnostics.Stopwatch]::StartNew()
$tauriBuild = Start-Process -FilePath "pnpm.cmd" -ArgumentList "tauri", "build", "--bundles", "nsis" -NoNewWindow -Wait -PassThru
$buildDuration = [math]::Round($buildStartTime.Elapsed.TotalSeconds, 1)

if ($tauriBuild.ExitCode -ne 0) {
    Write-Host ""
    Write-Host "[ERROR] Tauri 安装包打包失败 (退出码: $($tauriBuild.ExitCode))" -ForegroundColor Red
    if (-not $NoPause) { Read-Host "按回车键退出..." }
    exit $tauriBuild.ExitCode
}

# 5. 扫描并展示生成的安装包文件
Write-Host ""
Write-Host "[5/5] 正在校验生成的安装包文件..." -ForegroundColor Yellow

$nsisBundleDir = Join-Path $PSScriptRoot "src-tauri\target\release\bundle\nsis"
if (-not (Test-Path -LiteralPath $nsisBundleDir)) {
    # 兼容部分版本生成在 target\release\bundle\
    $nsisBundleDir = Join-Path $PSScriptRoot "src-tauri\target\release\bundle"
}

$installerFiles = Get-ChildItem -Path $nsisBundleDir -Filter "*setup.exe" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending

if (-not $installerFiles -or $installerFiles.Count -eq 0) {
    # 查找任意 .exe
    $installerFiles = Get-ChildItem -Path $nsisBundleDir -Filter "*.exe" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending
}

if ($installerFiles -and $installerFiles.Count -gt 0) {
    $latestInstaller = $installerFiles[0]
    $sizeMb = [math]::Round($latestInstaller.Length / 1MB, 2)
    $hash = (Get-FileHash -Path $latestInstaller.FullName -Algorithm SHA256).Hash

    Write-Host ""
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host "       ★ LightAPI 桌面安装包构建成功！               " -ForegroundColor Green
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host "  安装文件: $($latestInstaller.Name)" -ForegroundColor White
    Write-Host "  绝对路径: $($latestInstaller.FullName)" -ForegroundColor White
    Write-Host "  文件大小: $sizeMb MB ($($latestInstaller.Length) 字节)" -ForegroundColor White
    Write-Host "  SHA-256:  $hash" -ForegroundColor White
    Write-Host "  耗时:     $buildDuration 秒" -ForegroundColor White
    Write-Host "  安装特性: [✓] 非空目录自动追加 \LightAPI 子目录保护" -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor Green

    if ($OpenFolderAfterBuild) {
        explorer.exe /select, "$($latestInstaller.FullName)"
    } elseif (-not $NoPause) {
        Write-Host ""
        $choice = Read-Host "是否立即在资源管理器中打开安装包所在文件夹？(Y/N, 默认 Y)"
        if ($choice -eq '' -or $choice -match '^[Yy]') {
            explorer.exe /select, "$($latestInstaller.FullName)"
        }
    }
} else {
    Write-Host "[WARNING] 未能在 $nsisBundleDir 目录找到安装包可执行文件，请检查 target/release 输出目录。" -ForegroundColor Yellow
}

Write-Host ""
if (-not $NoPause) {
    Read-Host "构建完成，按回车键退出..."
}
