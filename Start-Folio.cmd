@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul || goto fail
where npm.cmd >nul 2>nul || goto fail
if not exist "node_modules\prosemirror-inputrules\package.json" (
  call npm.cmd ci || goto fail
)
call npm.cmd run build || goto fail
set "HOST=127.0.0.1"
set "PORT=3188"
echo Open http://127.0.0.1:3188 in your browser. Press Ctrl+C to stop.
node server.js --open
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Node.js 24, your network connection and whether port 3188 is in use.
pause
exit /b 1

