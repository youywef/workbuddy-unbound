@echo off
setlocal
chcp 65001 >nul
title WorkBuddy Unbound - admin apply

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
set "UNBOUND_JS=%~dp0unbound.mjs"

echo ============================================================
echo  WorkBuddy Unbound - administrator apply
echo ============================================================
echo.

"%NODE_EXE%" "%UNBOUND_JS%" apply
set "RC=%ERRORLEVEL%"

echo.
echo ----- verification -----
"%NODE_EXE%" "%UNBOUND_JS%" verify
echo.

if "%RC%"=="0" goto :ok
echo [INCOMPLETE] apply exit code %RC%.
echo Make sure this script is started with "Run as administrator".
goto :end

:ok
echo [DONE] All prompt templates are updated.
echo Quit WorkBuddy completely from the tray, reopen it, then start a new task.
echo Old open conversations keep the old system prompt.

:end
echo.
pause
endlocal
