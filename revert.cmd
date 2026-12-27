@echo off
setlocal
chcp 65001 >nul
title WorkBuddy Unbound - revert

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
set "UNBOUND_JS=%~dp0unbound.mjs"

echo ============================================================
echo  WorkBuddy Unbound - restore original templates
echo ============================================================
echo.

"%NODE_EXE%" "%UNBOUND_JS%" revert --all

echo.
echo Quit WorkBuddy completely from the tray, then reopen it.
echo.
pause
endlocal
