@echo off
chcp 65001 >nul
cd /d %~dp0
rem 依次尝试：系统 python → py 启动器 → 本机 Kimi 托管 Python（仅作者机器存在的兜底路径）
set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (where py >nul 2>nul && set "PY=py")
if not defined PY set "PY=C:\Users\李想\AppData\Roaming\kimi-desktop\daimon-share\daimon\runtime\python\.venv\Scripts\python.exe"
echo 正在启动曙光号 3D 火箭控制台（端口 4171，使用 %PY%）……
start "曙光号3D控制台（关闭此窗口即停止）" /min cmd /c "%PY% -m http.server 4171"
timeout /t 2 /nobreak >nul
start "" "http://localhost:4171/%%E7%%81%%AB%%E7%%AE%%AD%%E6%%8E%%A7%%E5%%88%%B6%%E5%%8F%%B03D.html"
echo 3D 火箭任务已在浏览器打开。页面加载后 Agent 会自动接管：自己点火、答题抢修、通关后再来一局；点面板上的"Agent 自动操作"可切换为手动。
