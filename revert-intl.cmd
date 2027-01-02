@echo off
setlocal
chcp 65001 >nul
title WorkBuddy AI - revert international
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
set "UNBOUND_JS=%~dp0unbound.mjs"
set "WB_ROOT=D:\international workbuddy\WorkBuddyAI"
echo ============================================================
echo  WorkBuddy Unbound - restore international WorkBuddy AI templates
echo  Root: %WB_ROOT%
echo ============================================================
echo.
"%NODE_EXE%" "%UNBOUND_JS%" revert --all --root "%WB_ROOT%"
echo.
echo Quit WorkBuddy AI completely from the tray, then reopen it.
echo.
pause
endlocal
