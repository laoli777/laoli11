@echo off
title jubensha 剧本杀服务器（关闭本窗口即停止）
cd /d "%~dp0"
set "PYEXE=%USERPROFILE%/AppData/Roaming/kimi-desktop/daimon-share/daimon/runtime/python/.venv/Scripts/python.exe"
echo ================================================
echo   jubensha 剧本杀 · 本地服务器
echo   浏览器约 3 秒后自动打开游戏页面
echo   和朋友一起玩：让他们访问下面显示的局域网地址
echo   想停止服务：直接关闭本窗口即可
echo ================================================
echo.
if not exist "%PYEXE%" (
  echo [错误] 找不到 Python 运行时：
  echo   %PYEXE%
  pause
  exit /b 1
)
start "打开游戏页面" cmd /c "timeout /t 3 /nobreak >/dev/null && start http://localhost:8000/"
"%PYEXE%" -m webserver --host 0.0.0.0 --port 8000
pause
