@echo off
if "%~1"=="" (
  echo Drag and drop .ttf/.otf files or a folder onto this .bat file to scramble GID order.
  pause
  exit /b 1
)
python "%~dp0scramble_gid.py" %*
echo.
pause
