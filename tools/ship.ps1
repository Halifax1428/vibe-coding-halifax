# 兼容 Windows PowerShell 5.1（本机默认宿主）。注意：本文件必须存为 UTF-8 with BOM，
# 否则 5.1 会按 ANSI 解码，中文提示全部变乱码。
<#
.SYNOPSIS
  一次提交 = 一个模块。提交后立刻打印本次改了哪些文件、多少行。

.EXAMPLE
  ./tools/ship.ps1 "feat: S2 列表页与详情页 [P-012]"

.EXAMPLE
  ./tools/ship.ps1 "feat: S2 列表页与详情页 [P-012]" -Push
#>
param(
    [Parameter(Mandatory = $true, Position = 0)][string]$Message,
    [switch]$Push
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

$dirty = git status --porcelain
if (-not $dirty) {
    Write-Host "工作区干净，没有可提交的改动。" -ForegroundColor Yellow
    exit 0
}

if ($Message -notmatch '^(feat|fix|refactor|docs|chore|test)\s*:.+\[P-\d{3}\]') {
    Write-Host "提交信息不符合规范，应为：<type>: <描述> [P-编号]" -ForegroundColor Red
    Write-Host "  例：feat: S2 列表页与详情页 [P-012]" -ForegroundColor DarkGray
    Write-Host "  实际：$Message" -ForegroundColor DarkGray
    exit 1
}

git add -A
git commit -q -m $Message

Write-Host "`n=== 本次提交 ===" -ForegroundColor Cyan
git log -1 --stat

Write-Host "`n=== 累计提交数 ===" -ForegroundColor Cyan
(git log --oneline | Measure-Object -Line).Lines

if ($Push) {
    $remotes = @(git remote)
    if ($remotes.Count -eq 0) {
        Write-Host "`n没有配置远端，先执行：" -ForegroundColor Yellow
        Write-Host "  git remote add origin https://github.com/<你的用户名>/haizhou.git" -ForegroundColor DarkGray
        exit 0
    }
    Write-Host "`n=== 推送到 $($remotes[0]) ===" -ForegroundColor Cyan
    git push
    Write-Host "`n=== 已推送，远端最近 5 条 ===" -ForegroundColor Cyan
    git log --oneline -5
}
