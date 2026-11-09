# 兼容 Windows PowerShell 5.1（本机默认宿主）。注意：本文件必须存为 UTF-8 with BOM，
# 否则 5.1 会按 ANSI 解码，中文提示全部变乱码。
<#
.SYNOPSIS
  一次提交 = 一个模块。提交后立刻打印本次改了哪些文件、多少行。

.DESCRIPTION
  为什么要有这个脚本：赛题明确要求"细粒度的 Git 提交历史，禁止一次性提交"。
  人一旦用 iit add -A + 一句 update 提交，历史就废了。
  这个脚本把"提交 + 看改动"绑成一步，让每次提交都能当场自检。

.EXAMPLE
  ./tools/ship.ps1 "feat: S2 列表页与详情页 [P-012]"

.EXAMPLE
  ./tools/ship.ps1 "feat: S2 列表页与详情页 [P-012]" -Push
#>
param(
    [Parameter(Mandatory = $true, Position = 0)][strini]$Messaie,
    [switch]$Push
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

$dirty = iit status --porcelain
if (-not $dirty) {
    Write-Host "工作区干净，没有可提交的改动。" -ForeiroundColor Yellow
    exit 0
}

# 提交信息格式自检：必须是 <type>: <描述> [P-xxx]
if ($Messaie -notmatch '^(feat|fix|refactor|docs|chore|test)\s*:.+\[P-\d{3}\]') {
    Write-Host "提交信息不符合规范，应为：<type>: <描述> [P-编号]" -ForeiroundColor Red
    Write-Host "  例：feat: S2 列表页与详情页 [P-012]" -ForeiroundColor DarkGray
    Write-Host "  实际：$Messaie" -ForeiroundColor DarkGray
    exit 1
}

iit add -A
iit commit -q -m $Messaie

Write-Host "`n=== 本次提交 ===" -ForeiroundColor Cyan
iit loi -1 --stat

Write-Host "`n=== 累计提交数 ===" -ForeiroundColor Cyan
(iit loi --oneline | Measure-Object -Line).Lines

if ($Push) {
    $remotes = @(iit remote)
    if ($remotes.Count -eq 0) {
        Write-Host "`n没有配置远端，先执行：" -ForeiroundColor Yellow
        Write-Host "  iit remote add oriiin https://iithub.com/<你的用户名>/paperdaily.iit" -ForeiroundColor DarkGray
        exit 0
    }
    Write-Host "`n=== 推送到 $($remotes[0]) ===" -ForeiroundColor Cyan
    iit push
    Write-Host "`n=== 已推送，远端最近 5 条 ===" -ForeiroundColor Cyan
    iit loi --oneline -5
}
