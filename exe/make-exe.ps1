<#
  Собирает uchi-bot.exe из файлов проекта с помощью IExpress (входит в Windows).

  Запуск (из корня проекта, в PowerShell):
      powershell -ExecutionPolicy Bypass -File exe\make-exe.ps1

  Результат: uchi-bot.exe в корне проекта.
#>
param(
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

Write-Host ''
Write-Host '  Сборка uchi-bot.exe' -ForegroundColor Green
Write-Host '  --------------------' -ForegroundColor DarkGray

# --- 0. Node.js нужен и для сборки, и для работы exe -----------------
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  foreach ($p in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
    if (Test-Path $p) { $node = $p; break }
  }
}
if (-not $node) {
  Write-Host '  Node.js не найден. Установите с https://nodejs.org/ru (кнопка LTS).' -ForegroundColor Red
  exit 1
}
Write-Host "  Node.js: $node"

# --- 1. Сборка dist -------------------------------------------------
if (-not $SkipBuild) {
  Write-Host '  Собираю dist...' -ForegroundColor DarkGray
  & $node build.js | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'build.js завершился с ошибкой' }
}

# --- 2. payload -----------------------------------------------------
$payload = Join-Path $root 'payload'
if (Test-Path $payload) { Remove-Item $payload -Recurse -Force }
New-Item -ItemType Directory -Path $payload | Out-Null

$files = @(
  @('app\server.js',            'app\server.js'),
  @('app\index.html',           'app\index.html'),
  @('dist\core.js',             'dist\core.js'),
  @('dist\panel.js',            'dist\panel.js'),
  @('dist\uchi-bot.user.js',    'dist\uchi-bot.user.js'),
  @('demo\index.html',          'demo\index.html'),
  @('package.json',             'package.json'),
  @('README.md',                'README.md'),
  @('build.js',                 'build.js')
)

$sedFiles = New-Object System.Collections.ArrayList
$i = 0
foreach ($pair in $files) {
  $src = Join-Path $root $pair[0]
  if (-not (Test-Path $src)) { Write-Host "  пропуск (нет файла): $($pair[0])" -ForegroundColor Yellow; continue }
  $dst = Join-Path $payload $pair[1]
  $dstDir = Split-Path -Parent $dst
  if (-not (Test-Path $dstDir)) { New-Item -ItemType Directory -Path $dstDir -Force | Out-Null }
  Copy-Item $src $dst -Force
  [void]$sedFiles.Add("FILE$i=`"$($pair[1])`"")
  $i++
}

# лаунчер (PowerShell) кладём в корень payload
Copy-Item (Join-Path $root 'exe\app.ps1') (Join-Path $payload 'app.ps1') -Force
[void]$sedFiles.Add("FILE$i=`"app.ps1`"")

$fileLines = ($sedFiles -join "`r`n")
$fileRefs = (($sedFiles | ForEach-Object { '%' + ($_ -replace '=.*$', '') + '%' }) -join "`r`n")
$target = Join-Path $root 'uchi-bot.exe'

# --- 3. SED для IExpress -------------------------------------------
$sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=0
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=%InstallPrompt%
DisplayLicense=%DisplayLicense%
FinishMessage=%FinishMessage%
TargetName=%TargetName%
FriendlyName=%FriendlyName%
AppLaunched=%AppLaunched%
PostInstallCmd=%PostInstallCmd%
AdminQuietInstCmd=%AdminQuietInstCmd%
UserQuietInstCmd=%UserQuietInstCmd%
SourceFiles=SourceFiles
[Strings]
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$target
FriendlyName=Pomoshchnik Uchi.ru
AppLaunched=powershell -NoProfile -ExecutionPolicy Bypass -File app.ps1
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
$fileLines
[SourceFiles]
SourceFiles0=$payload\
[SourceFiles0]
$fileRefs
"@

$sedPath = Join-Path $root 'uchi-bot.sed'
Set-Content -Path $sedPath -Value $sed -Encoding Unicode
Write-Host "  Конфигурация: uchi-bot.sed ($($sedFiles.Count) файлов)" -ForegroundColor DarkGray

# --- 4. Упаковка ---------------------------------------------------
if (Test-Path $target) { Remove-Item $target -Force }
Write-Host '  Упаковываю через IExpress...' -ForegroundColor DarkGray
$proc = Start-Process -FilePath 'iexpress.exe' -ArgumentList '/N', $sedPath -Wait -PassThru -NoNewWindow
if (-not (Test-Path $target)) {
  Write-Host ''
  Write-Host '  IExpress не создал файл.' -ForegroundColor Red
  Write-Host '  Проверьте uchi-bot.sed и путь к iexpress.exe (C:\Windows\System32).' -ForegroundColor Yellow
  exit 1
}

$size = [math]::Round((Get-Item $target).Length / 1MB, 2)
Write-Host ''
Write-Host "  Готово: uchi-bot.exe ($size МБ)" -ForegroundColor Green
Write-Host '  Двойной клик — приложение откроется в браузере.' -ForegroundColor DarkGray
Write-Host ''
