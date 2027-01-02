@echo off
setlocal
chcp 65001 >nul
title WorkBuddy Unbound - doctor
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
set "UNBOUND_JS=%~dp0unbound.mjs"
"%NODE_EXE%" "%UNBOUND_JS%" doctor
echo.
pause
endlocal
