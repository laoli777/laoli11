@echo off
chcp 65001 >nul
echo ========================================
echo   剧本杀项目 - 推送至 GitHub
echo ========================================
echo.

cd /d "%~dp0"

echo [1/4] 检查 Git 仓库...
git rev-parse --git-dir >nul 2>&1
if errorlevel 1 (
    echo 错误：当前目录不是 Git 仓库！
    pause
    exit /b 1
)

echo [2/4] 检查 GitHub 远程仓库...
git remote get-url github >nul 2>&1
if errorlevel 1 (
    echo 添加 GitHub 远程仓库...
    git remote add github https://github.com/laoli777/laoli11.git
) else (
    echo GitHub 远程仓库已存在
)

echo [3/4] 确保所有变更已提交...
git diff --quiet --cached
if errorlevel 1 (
    echo 暂存区有未提交内容，正在提交...
    git commit -m "chore: 自动提交未暂存变更"
) else (
    echo 暂存区无未提交内容
)

git diff --quiet
if errorlevel 1 (
    echo 工作区有未提交修改，正在提交...
    git add -A
    git commit -m "chore: 自动提交工作区变更"
) else (
    echo 工作区无未提交修改
)

echo [4/4] 强制推送到 GitHub（覆盖远程内容）...
git push github main --force

if errorlevel 1 (
    echo.
    echo ========================================
    echo   推送失败！可能原因：
    echo   1. 需要输入 GitHub 用户名和 Token
    echo   2. 网络连接问题
    echo   3. 仓库权限不足
    echo.
    echo   提示：GitHub 已不支持密码登录，
    echo   密码栏需输入 Personal Access Token。
    echo   生成地址：github.com/settings/tokens
    echo ========================================
    pause
    exit /b 1
)

echo.
echo ========================================
echo   推送成功！
echo   仓库地址：https://github.com/laoli777/laoli11
echo ========================================
pause
