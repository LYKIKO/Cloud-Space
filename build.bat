@echo off
setlocal
pushd "%~dp0" || exit /b 1
where.exe npm.cmd >nul 2>&1 || goto :missing
call npm.cmd ls --depth=0 --include=dev >nul 2>&1
if errorlevel 1 (
  call npm.cmd ci --include=dev --no-audit --no-fund
  if errorlevel 1 goto :failed
)
call npm.cmd run dist:win
if errorlevel 1 goto :failed
echo Build complete. Both EXEs and version.json are in "%CD%\release".
echo Keep .update-keys\update-private.pem private and backed up.
set "result=0"
goto :done
:missing
echo Install Node.js 22.12 or later with npm.
:failed
echo Build failed. Check the messages above.
set "result=1"
:done
popd
if /i not "%~1"=="--no-pause" if not defined CI pause
exit /b %result%
