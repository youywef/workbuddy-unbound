@echo off
setlocal
chcp 65001 >nul
title WorkBuddy Unbound - verify
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
set "UNBOUND_JS=%~dp0unbound.mjs"
"%NODE_EXE%" "%UNBOUND_JS%" verify
echo.
echo Tip: after apply, quit the app completely from the tray, reopen it, start a NEW task, then run this again.
echo.
pause
endlocal
