@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-single.ps1"
if %errorlevel% neq 0 (
  echo.
  echo [오류] 단일 파일 빌드에 실패했습니다.
  pause
  exit /b %errorlevel%
)
pause
