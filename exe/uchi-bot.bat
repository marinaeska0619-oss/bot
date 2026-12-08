@echo off
rem ============================================================
rem  Помощник Учи.ру — лаунчер для Windows
rem  Собирает свежие файлы, находит Node.js, открывает приложение.
rem  Этот файл упаковывается в uchi-bot.exe (см. exe/README.md).
rem ============================================================
setlocal EnableExtensions
title Pomoshchnik Uchi.ru
cd /d "%~dp0"

rem --- 1. Node.js -------------------------------------------------
set "NODE_EXE="
where node >nul 2>nul && set "NODE_EXE=node"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

if not defined NODE_EXE (
  echo.
  echo   Ne nayden Node.js.
  echo   Ustanovite ego: https://nodejs.org/ru  ^(knopka LTS^)
  echo   i zapustite etot fayl snova.
  echo.
  pause
  exit /b 1
)

rem --- 2. Svezhiye sobrannye fayly (esli est ishodniki) ----------
if exist "build.js" if exist "src" (
  "%NODE_EXE%" build.js >nul 2>nul
)

rem --- 3. Zapusk ---------------------------------------------------
echo Zapuskayu Pomoshchnik Uchi.ru...
"%NODE_EXE%" "app\server.js"
if errorlevel 1 (
  echo.
  echo   Prilozhenie zavershilos s oshibkoy.
  pause
)
endlocal
