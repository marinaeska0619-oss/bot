<#
  Помощник Учи.ру — оконный лаунчер (Windows PowerShell / IExpress).
  Ищет Node.js, собирает dist при наличии исходников и запускает сервер.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Show-Error([string]$text) {
  Write-Host ''
  Write-Host "  $text" -ForegroundColor Red
  Write-Host ''
  Read-Host '  Нажмите Enter, чтобы закрыть'
  exit 1
}

# --- Node.js -------------------------------------------------------
$node = $null
$cmd = Get-Command node -ErrorAction SilentlyContinue
if ($cmd) { $node = $cmd.Source }
foreach ($candidate in @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe",
    "$env:LOCALAPPDATA\Programs\nodejs\node.exe"
  )) {
  if (-not $node -and (Test-Path $candidate)) { $node = $candidate }
}

if (-not $node) {
  Show-Error @'
Node.js не найден.
Установите его с https://nodejs.org/ru (кнопка LTS), затем запустите снова.
'@
}

# --- Свежая сборка ------------------------------------------------
if ((Test-Path (Join-Path $root 'build.js')) -and (Test-Path (Join-Path $root 'src'))) {
  & $node (Join-Path $root 'build.js') | Out-Null
}

# --- Запуск -------------------------------------------------------
Write-Host ''
Write-Host '  Помощник Учи.ру' -ForegroundColor Green
Write-Host '  Открываю приложение в браузере...' -ForegroundColor DarkGray
Write-Host ''

& $node (Join-Path $root 'app\server.js')
if ($LASTEXITCODE -ne 0) {
  Show-Error "Приложение завершилось с кодом $LASTEXITCODE."
}
