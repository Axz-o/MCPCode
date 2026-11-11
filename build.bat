@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" py -3 -m venv .venv
".venv\Scripts\python.exe" -m pip install --no-build-isolation -e ".[dev]"
if errorlevel 1 exit /b 1
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean --onedir --windowed --name "MCP Code" --paths . mcp_code\app.py
if errorlevel 1 exit /b 1
rem PyInstaller may pick an unrelated ICU DLL from PATH (e.g. Poppler). Windows 11 supplies the compatible ICU runtime.
if exist "dist\MCP Code\_internal\icuuc.dll" del /q "dist\MCP Code\_internal\icuuc.dll"
