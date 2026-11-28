@echo off
setlocal enabledelayedexpansion
title AirEnglish - One-Click Windows Installer

echo ==================================================
echo      AirEnglish - Windows Automatic Installer
echo ==================================================
echo.

:: 1. Verify real Python 3 (not Microsoft Store stub)
python -c "import sqlite3, sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
if errorlevel 1 (
    echo [!] Python 3 was not found. Attempting automatic installation via winget...
    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    if errorlevel 1 (
        echo.
        echo [X] Please install Python 3 from https://www.python.org/downloads/
        echo     ^(Make sure to check "Add Python to PATH"^) and run this installer again.
        pause
        exit /b 1
    )
    echo.
    echo [i] Python installed! Please close and double-click Install-Windows.bat once more.
    pause
    exit /b 0
)

:: 2. Copy clean app files to %LOCALAPPDATA%\AirEnglish (preserving data\ folder!)
set "SRC_DIR=%~dp0"
set "INSTALL_DIR=%LOCALAPPDATA%\AirEnglish"

echo [*] Installing AirEnglish to: "%INSTALL_DIR%"
if not exist "%INSTALL_DIR%\frontend" mkdir "%INSTALL_DIR%\frontend"

xcopy "%SRC_DIR%backend" "%INSTALL_DIR%\backend\" /E /I /Y /Q >nul
xcopy "%SRC_DIR%assets" "%INSTALL_DIR%\assets\" /E /I /Y /Q >nul
xcopy "%SRC_DIR%frontend\dist" "%INSTALL_DIR%\frontend\dist\" /E /I /Y /Q >nul
copy /Y "%SRC_DIR%run.py" "%INSTALL_DIR%\run.py" >nul
if exist "%SRC_DIR%README.md" copy /Y "%SRC_DIR%README.md" "%INSTALL_DIR%\README.md" >nul

:: 3. Create windowless VBScript launcher so no black console window appears
set "VBS_PATH=%INSTALL_DIR%\Start-AirEnglish.vbs"
(
echo Set WshShell = CreateObject^("WScript.Shell"^)
echo WshShell.CurrentDirectory = "%INSTALL_DIR%"
echo WshShell.Run "pythonw ""%INSTALL_DIR%\run.py""", 0, False
) > "%VBS_PATH%"

:: 4. Create Desktop and Start Menu shortcuts with custom icon.ico
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$paths = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')); " ^
  "foreach ($p in $paths) { " ^
  "  $lnk = $ws.CreateShortcut((Join-Path $p 'AirEnglish.lnk')); " ^
  "  $lnk.TargetPath = 'wscript.exe'; " ^
  "  $lnk.Arguments = '\"%VBS_PATH%\"'; " ^
  "  $lnk.WorkingDirectory = '%INSTALL_DIR%'; " ^
  "  $lnk.IconLocation = '%INSTALL_DIR%\assets\icon.ico'; " ^
  "  $lnk.Description = 'AirEnglish - Daily English Practice'; " ^
  "  $lnk.Save(); " ^
  "}"

echo.
echo [OK] AirEnglish installed successfully!
echo      Shortcut created on your Desktop and Start Menu.
echo.
echo [*] Launching AirEnglish...
wscript.exe "%VBS_PATH%"
timeout /t 2 >nul
exit /b 0
