@echo off
chcp 65001 >nul
cd /d %~dp0
rem 依次尝试：系统 python → py 启动器 → 本机 Kimi 托管 Python（仅作者机器存在的兜底路径）
set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (where py >nul 2>nul && set "PY=py")
if not defined PY set "PY=C:\Users\李想\AppData\Roaming\kimi-desktop\daimon-share\daimon\runtime\python\.venv\Scripts\python.exe"
echo 正在启动曙光号观战转播服务（端口 4170，使用 %PY%）……
start "曙光号观战服务（关闭此窗口即停止）" /min cmd /c "%PY% -m http.server 4170"
timeout /t 2 /nobreak >nul
start "" "http://localhost:4170/%%E8%%A7%%82%%E6%%88%%98%%E5%%8F%%B0.html"
echo 观战页已在浏览器打开。让 Agent 在本文件夹运行 python game.py 的命令，页面会自动转播。
