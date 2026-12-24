@echo off
chcp 65001 >nul
echo [Node.js - 24 이상 필요]
node -v || echo   없음
echo [JDK - 21 필요]
java -version || echo   없음
echo [Android SDK]
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" (echo   있음: %LOCALAPPDATA%\Android\Sdk) else (echo   없음)
pause
