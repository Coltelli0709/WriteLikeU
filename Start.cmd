@echo off
cd /d "%~dp0"
curl.exe --noproxy "*" -fs --max-time 2 http://127.0.0.1:8765/ | findstr /C:"WriteLikeU" >nul
if not errorlevel 1 (
  start "" "http://127.0.0.1:8765/"
  exit /b
)
python app.py
pause
